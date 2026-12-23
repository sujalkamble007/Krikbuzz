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
  AskController,
  AskService,
  ASK_ANSWER_GENERATOR,
  GroqAskAnswerGenerator,
  type AskAnswerGenerator,
  COMMENTARY_GENERATOR,
  CommentaryController,
  type CommentaryGenerator,
  CommentaryQueueService,
  CommentaryService,
  DeterministicIntentClassifier,
  FactualCommentaryGenerator,
  GroqCommentaryGenerator,
  GroqInningsSummaryGenerator,
  GroqIntentClassifier,
  INTENT_CLASSIFIER,
  InningsSummaryController,
  type InningsSummaryGenerator,
  InningsSummaryService,
  type IntentClassifier,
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
} from "./modules/chat";
import { FeedController, FeedService } from "./modules/feed";
import {
  MatchesController,
  MatchesService,
  MatchSimulatorService,
  MatchOutboxService,
} from "./modules/matches";
import {
  PredictionsController,
  PredictionsService,
} from "./modules/predictions";
import { RealtimeHubService, RedisPubSubBusService } from "./modules/realtime";
import { PushController } from "./modules/push/push.controller";
import { PushService } from "./modules/push/push.service";

export interface ApplicationOverrides {
  prisma?: PrismaClient;
  loginRateLimiter?: LoginRateLimiter;
  moderationProvider?: ModerationProvider;
  chatRateLimiter?: ChatRateLimiter;
  commentaryGenerator?: CommentaryGenerator;
  intentClassifier?: IntentClassifier;
  askAnswerGenerator?: AskAnswerGenerator;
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
      new GroqModerationProvider(env.groqApiKeys, env.groqModerationModel);
    const commentaryGenerator =
      overrides?.commentaryGenerator ??
      (env.groqApiKeys.length > 0 || env.geminiApiKey || env.openRouterApiKey
        ? new GroqCommentaryGenerator(
            env.groqApiKeys,
            env.groqCommentaryModel,
            undefined,
            undefined,
            env.openRouterApiKey
              ? {
                  apiKey: env.openRouterApiKey,
                  models: env.openRouterCommentaryModels,
                }
              : undefined,
            env.geminiApiKey
              ? {
                  apiKey: env.geminiApiKey,
                  model: env.geminiModel,
                  dailyLimit: env.geminiDailyLimit,
                }
              : undefined,
            env.commentaryAiRatio,
          )
        : new FactualCommentaryGenerator());
    const inningsSummaryGenerator: InningsSummaryGenerator | undefined =
      env.groqApiKeys.length > 0
        ? new GroqInningsSummaryGenerator(
            env.groqApiKeys,
            env.groqCommentaryModel,
          )
        : undefined;
    const intentClassifier =
      overrides?.intentClassifier ??
      (env.groqApiKeys.length > 0
        ? new GroqIntentClassifier(env.groqApiKeys, env.groqAskModel)
        : new DeterministicIntentClassifier());
    const askAnswerGenerator =
      overrides?.askAnswerGenerator ??
      new GroqAskAnswerGenerator(env.groqApiKeys, env.groqAskModel);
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
              "password_hash",
              "*.password_hash",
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
              "REDIS_FALLBACK_URL",
              "*.REDIS_FALLBACK_URL",
              "groqApiKey",
              "*.groqApiKey",
              "groqApiKeys",
              "*.groqApiKeys",
              "GROQ_API_KEY",
              "*.GROQ_API_KEY",
              "GROQ_API_KEY1",
              "*.GROQ_API_KEY1",
              "GROQ_API_KEY2",
              "*.GROQ_API_KEY2",
              "openRouterApiKey",
              "*.openRouterApiKey",
              "OPENROUTER_API_KEY",
              "*.OPENROUTER_API_KEY",
              "geminiApiKey",
              "*.geminiApiKey",
              "GEMINI_API_KEY",
              "*.GEMINI_API_KEY",
              "cricApiKey",
              "*.cricApiKey",
              "CRICAPI_KEY",
              "*.CRICAPI_KEY",
              "sportmonksApiToken",
              "*.sportmonksApiToken",
              "SPORTMONKS_API_TOKEN",
              "*.SPORTMONKS_API_TOKEN",
              "vapidPrivateKey",
              "*.vapidPrivateKey",
              "VAPID_PRIVATE_KEY",
              "*.VAPID_PRIVATE_KEY",
              "*.endpoint",
              "*.auth",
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
        FeedController,
        PredictionsController,
        ChatController,
        CommentaryController,
        InningsSummaryController,
        AskController,
        PushController,
      ],
      providers: [
        { provide: APP_ENV, useValue: env },
        { provide: PRISMA_CLIENT, useValue: prismaClient },
        { provide: OWNS_PRISMA_CLIENT, useValue: ownsPrisma },
        { provide: LOGIN_RATE_LIMITER, useValue: loginRateLimiter },
        { provide: MODERATION_PROVIDER, useValue: moderationProvider },
        { provide: COMMENTARY_GENERATOR, useValue: commentaryGenerator },
        { provide: INTENT_CLASSIFIER, useValue: intentClassifier },
        { provide: ASK_ANSWER_GENERATOR, useValue: askAnswerGenerator },
        chatRateLimiterProvider,
        PrismaLifecycle,
        Dependencies,
        PasswordService,
        TokenService,
        AuthService,
        JwtAuthGuard,
        RolesGuard,
        MatchesService,
        FeedService,
        PredictionsService,
        ChatService,
        RedisPubSubBusService,
        RealtimeHubService,
        CommentaryService,
        CommentaryQueueService,
        {
          provide: InningsSummaryService,
          useFactory: (prisma: PrismaClient) =>
            new InningsSummaryService(prisma, inningsSummaryGenerator),
          inject: [PRISMA_CLIENT],
        },
        AskService,
        PushService,
        MatchSimulatorService,
        MatchOutboxService,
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
  const httpInstance = app.getHttpAdapter().getInstance() as {
    disable?: (setting: string) => void;
    set?: (setting: string, value: string) => void;
  };
  httpInstance.disable?.("x-powered-by");
  // Only the explicitly enabled, loopback-bound gateway can supply client IPs.
  if (env.trustLoopbackProxy) httpInstance.set?.("trust proxy", "loopback");
  app.use(
    (
      _req: unknown,
      res: {
        setHeader: (name: string, value: string) => void;
        removeHeader: (name: string) => void;
      },
      next: () => void,
    ) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("X-Frame-Options", "DENY");
      res.removeHeader("X-Powered-By");
      next();
    },
  );
  app.setGlobalPrefix("api");
  app.enableCors({
    origin: env.origins,
    methods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });
  app.useGlobalFilters(new SafeExceptionFilter());
  app.get(RealtimeHubService).attach(app.getHttpServer());
  return app;
}
