import "reflect-metadata";
import { type DynamicModule, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Logger, LoggerModule } from "nestjs-pino";
import { APP_ENV, parseEnvironment } from "./config/environment";
import { HealthController } from "./health/health.controller";
import { SafeExceptionFilter } from "./http/exception.filter";
import { Dependencies } from "./infrastructure/dependencies";
import { SocketProbe } from "./realtime/socket-probe";

@Module({})
class AppModule {
  static register(input: Record<string, string | undefined>): DynamicModule {
    const env = parseEnvironment(input);
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.logLevel,
            redact: [
              "req.headers.authorization",
              "req.headers.cookie",
              "res.headers.set-cookie",
              "password",
              "*.password",
              "token",
              "*.token",
              "secret",
              "*.secret",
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
      controllers: [HealthController],
      providers: [
        { provide: APP_ENV, useValue: env },
        Dependencies,
        SocketProbe,
      ],
    };
  }
}

export async function createApplication(
  input: Record<string, string | undefined>,
) {
  const env = parseEnvironment(input);
  const app = await NestFactory.create(AppModule.register(input), {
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
