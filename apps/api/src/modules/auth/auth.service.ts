import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { timingSafeEqual } from "node:crypto";
import { Prisma, type PrismaClient, type User } from "@krikbuzz/database";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import {
  loginSchema,
  parseOrBadRequest,
  provisionAdminSchema,
  signupSchema,
} from "./auth.schemas";
import {
  LOGIN_RATE_LIMITER,
  PRISMA_CLIENT,
  type AuthResponse,
  type LoginRateLimiter,
  type PublicUser,
} from "./auth.types";
import { PasswordService } from "./password.service";
import { TokenService } from "./token.service";

function isUniqueConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2002";
  }
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.emailNormalized,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnvironment,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    @Inject(LOGIN_RATE_LIMITER)
    private readonly loginRateLimiter: LoginRateLimiter,
  ) {}

  async signup(rawInput: unknown): Promise<AuthResponse> {
    const input = parseOrBadRequest(signupSchema, rawInput);
    const passwordHash = await this.passwords.hash(input.password);

    let user: User;
    try {
      user = await this.prisma.user.create({
        data: {
          emailNormalized: input.email,
          name: input.name,
          passwordHash,
          // Role is always assigned server-side to prevent self-promotion.
          role: "fan",
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException("Email already registered");
      }
      throw error;
    }

    const token = this.tokens.sign({
      sub: user.id,
      email: user.emailNormalized,
      role: user.role,
    });
    return { token, user: toPublicUser(user) };
  }

  async login(rawInput: unknown, clientIp: string): Promise<AuthResponse> {
    const input = parseOrBadRequest(loginSchema, rawInput);
    const rateKey = `${input.email}|${clientIp}`;
    const allowed = await this.loginRateLimiter.consume(rateKey);
    if (!allowed) {
      throw new HttpException(
        "Too Many Requests",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { emailNormalized: input.email },
    });
    if (!user) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const validPassword = await this.passwords.verify(
      user.passwordHash,
      input.password,
    );
    if (!validPassword) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const token = this.tokens.sign({
      sub: user.id,
      email: user.emailNormalized,
      role: user.role,
    });
    return { token, user: toPublicUser(user) };
  }

  async getMe(userId: string): Promise<{ user: PublicUser }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new UnauthorizedException("User not found");
    }
    return { user: toPublicUser(user) };
  }

  async provisionAdmin(
    rawInput: unknown,
    providedSecret: string | undefined,
  ): Promise<{ user: PublicUser }> {
    const configuredSecret = this.env.adminProvisionSecret;
    if (
      !configuredSecret ||
      !providedSecret ||
      !timingSafeStringEqual(providedSecret, configuredSecret)
    ) {
      throw new ForbiddenException("Forbidden");
    }

    const input = parseOrBadRequest(provisionAdminSchema, rawInput);
    const passwordHash = await this.passwords.hash(input.password);
    let user: User;
    try {
      // Provisioning creates an account without overwriting existing credentials or roles.
      user = await this.prisma.user.create({
        data: {
          emailNormalized: input.email,
          name: input.name,
          passwordHash,
          role: "admin",
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException("Email already registered");
      }
      throw error;
    }
    return { user: toPublicUser(user) };
  }
}
