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
  COMMENTARY_GENERATOR,
  CommentaryController,
  type CommentaryGenerator,
  CommentaryQueueService,
  CommentaryService,
  FactualCommentaryGenerator,
  GroqCommentaryGenerator,
} from "./modules/ai";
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
  CHAT_RATE_LIMITER,
  ChatController,
  type ChatRateLimiter,
  ChatService,
  GroqModerationProvider,
  MODERATION_PROVIDER,
  type ModerationProvider,
  RedisChatRateLimiter,
  RuleBasedModerationProvider,
} from "./modules/chat";
import {
  MatchesController,
  MatchesService,
  MatchSimulatorService,
} from "./modules/matches";
import {
  PredictionsController,
  PredictionsService,
} from "./modules/predictions";
import { RealtimeHubService } from "./modules/realtime";

export interface ApplicationOverrides {
  prisma?: PrismaClient;
  loginRateLimiter?: LoginRateLimiter;
  moderationProvider?: ModerationProvider;
  chatRateLimiter?: ChatRateLimiter;
  commentaryGenerator?: CommentaryGenerator;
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
    const moderationProvider =
      overrides?.moderationProvider ??
      (env.groqApiKey
        ? new GroqModerationProvider(env.groqApiKey, env.groqModel)
        : new RuleBasedModerationProvider());
    const commentaryGenerator =
      overrides?.commentaryGenerator ??
      (env.groqApiKey
        ? new GroqCommentaryGenerator(env.groqApiKey, env.groqModel)
        : new FactualCommentaryGenerator());
    const chatRateLimiterProvider = overrides?.chatRateLimiter
      ? { provide: CHAT_RATE_LIMITER, useValue: overrides.chatRateLimiter }
      : { provide: CHAT_RATE_LIMITER, useClass: RedisChatRateLimiter };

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
              "groqApiKey",
              "*.groqApiKey",
              "GROQ_API_KEY",
              "*.GROQ_API_KEY",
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
      controllers: [
        HealthController,
        AuthController,
        MatchesController,
        PredictionsController,
        ChatController,
        CommentaryController,
      ],
      providers: [
        { provide: APP_ENV, useValue: env },
        { provide: PRISMA_CLIENT, useValue: prismaClient },
        { provide: OWNS_PRISMA_CLIENT, useValue: ownsPrisma },
        { provide: LOGIN_RATE_LIMITER, useValue: loginRateLimiter },
        { provide: MODERATION_PROVIDER, useValue: moderationProvider },
        { provide: COMMENTARY_GENERATOR, useValue: commentaryGenerator },
        chatRateLimiterProvider,
        PrismaLifecycle,
        Dependencies,
        PasswordService,
        TokenService,
        AuthService,
        JwtAuthGuard,
        RolesGuard,
        MatchesService,
        PredictionsService,
        ChatService,
        RealtimeHubService,
        CommentaryService,
        CommentaryQueueService,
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
  app.get(RealtimeHubService).attach(app.getHttpServer());
  return app;
}
