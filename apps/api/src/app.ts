import "reflect-metadata";
import {
  type DynamicModule,
  Inject,
  Injectable,
  Module,
  type OnModuleDestroy,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Logger, LoggerModule } from "nestjs-pino";
import { createPrismaClient, type PrismaClient } from "@krikbuzz/database";
import {
  APP_ENV,
  type AppEnvironment,
  parseEnvironment,
} from "./config/environment";
import { HealthController } from "./health/health.controller";
import { SafeExceptionFilter } from "./http/exception.filter";
import { Dependencies } from "./infrastructure/dependencies";
import {
  AuthController,
  AuthService,
  InMemoryLoginRateLimiter,
  JwtAuthGuard,
  LOGIN_RATE_LIMITER,
  type LoginRateLimiter,
  PRISMA_CLIENT,
  PasswordService,
  RolesGuard,
  TokenService,
} from "./modules/auth";
import {
  MatchesController,
  MatchesService,
  MatchSimulatorService,
} from "./modules/matches";
import { SocketProbe } from "./realtime/socket-probe";

export interface ApplicationOverrides {
  prisma?: PrismaClient;
  loginRateLimiter?: LoginRateLimiter;
}

const OWNS_PRISMA_CLIENT = Symbol("OWNS_PRISMA_CLIENT");

@Injectable()
class PrismaLifecycle implements OnModuleDestroy {
  constructor(
    @Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient,
    @Inject(OWNS_PRISMA_CLIENT) private readonly ownsClient: boolean,
  ) {}

  async onModuleDestroy() {
    if (this.ownsClient) {
      await this.prisma.$disconnect();
    }
  }
}

@Module({})
class AppModule {
  static register(
    env: AppEnvironment,
    overrides?: ApplicationOverrides,
  ): DynamicModule {
    const ownsPrisma = overrides?.prisma === undefined;
    const prismaClient =
      overrides?.prisma ?? createPrismaClient(env.databaseUrl);
    const loginRateLimiter =
      overrides?.loginRateLimiter ?? new InMemoryLoginRateLimiter();

    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.logLevel,
            redact: [
              "req.headers.authorization",
              "req.headers.cookie",
              'req.headers["x-admin-provision-secret"]',
              "res.headers.set-cookie",
              "authorization",
              "*.authorization",
              "password",
              "*.password",
              "passwordHash",
              "*.passwordHash",
              "token",
              "*.token",
              "secret",
              "*.secret",
              "jwtSecret",
              "*.jwtSecret",
              "JWT_SECRET",
              "*.JWT_SECRET",
              "adminProvisionSecret",
              "*.adminProvisionSecret",
              "ADMIN_PROVISION_SECRET",
              "*.ADMIN_PROVISION_SECRET",
              "databaseUrl",
              "*.databaseUrl",
              "database_url",
              "*.database_url",
              "DATABASE_URL",
              "*.DATABASE_URL",
              "redisUrl",
              "*.redisUrl",
              "redis_url",
              "*.redis_url",
              "REDIS_URL",
              "*.REDIS_URL",
            ],
            serializers: {
              req: (req) => ({
                id: req.id,
                method: req.method,
                path: req.url?.split("?")[0],
              }),
            },
          },
        }),
      ],
      controllers: [HealthController, AuthController, MatchesController],
      providers: [
        { provide: APP_ENV, useValue: env },
        { provide: PRISMA_CLIENT, useValue: prismaClient },
        { provide: OWNS_PRISMA_CLIENT, useValue: ownsPrisma },
        { provide: LOGIN_RATE_LIMITER, useValue: loginRateLimiter },
        PrismaLifecycle,
        Dependencies,
        SocketProbe,
        PasswordService,
        TokenService,
        AuthService,
        JwtAuthGuard,
        RolesGuard,
        MatchesService,
        MatchSimulatorService,
      ],
    };
  }
}

export async function createApplication(
  input: Record<string, string | undefined>,
  overrides?: ApplicationOverrides,
) {
  const env = parseEnvironment(input);
  const app = await NestFactory.create(AppModule.register(env, overrides), {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix("api");
  app.enableCors({
    origin: env.origins,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });
  app.useGlobalFilters(new SafeExceptionFilter());
  app.get(SocketProbe).attach(app.getHttpServer());
  return app;
}
