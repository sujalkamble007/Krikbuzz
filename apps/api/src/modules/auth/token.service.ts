import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import * as jwt from "jsonwebtoken";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import type { JwtPayload, UserRole } from "./auth.types";

function isUserRole(value: unknown): value is UserRole {
  return value === "fan" || value === "admin";
}

@Injectable()
export class TokenService {
  constructor(@Inject(APP_ENV) private readonly env: AppEnvironment) {}

  sign(payload: JwtPayload): string {
    return jwt.sign(
      { sub: payload.sub, email: payload.email, role: payload.role },
      this.env.jwtSecret,
      {
        algorithm: "HS256",
        expiresIn: this.env.jwtExpiresIn as jwt.SignOptions["expiresIn"],
      },
    );
  }

  verify(token: string): JwtPayload {
    try {
      const decoded = jwt.verify(token, this.env.jwtSecret, {
        algorithms: ["HS256"],
      });
      if (typeof decoded !== "object" || decoded === null) {
        throw new UnauthorizedException("Invalid token");
      }
      const { sub, email, role } = decoded as Record<string, unknown>;
      if (
        typeof sub !== "string" ||
        sub.length === 0 ||
        typeof email !== "string" ||
        email.length === 0 ||
        !isUserRole(role)
      ) {
        throw new UnauthorizedException("Invalid token");
      }
      return { sub, email, role };
    } catch {
      throw new UnauthorizedException("Invalid or expired token");
    }
  }
}
