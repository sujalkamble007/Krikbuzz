import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { CommentaryService } from "./commentary.service";
import type { CommentaryBallInput } from "./commentary.types";

const QUEUE_NAME = "ball-commentary";
const WORKER_CONCURRENCY = 2;

@Injectable()
export class CommentaryQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CommentaryQueueService.name);
  private queueConnection: Redis | null = null;
  private workerConnection: Redis | null = null;
  private queue: Queue<CommentaryBallInput> | null = null;
  private worker: Worker<CommentaryBallInput> | null = null;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnvironment,
    private readonly commentary: CommentaryService,
  ) {}

  onModuleInit(): void {
    if (!this.env.commentaryWorkerEnabled) {
      return;
    }

    const redisOptions = {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
    } as const;

    this.queueConnection = new Redis(this.env.redisUrl, redisOptions);
    this.workerConnection = new Redis(this.env.redisUrl, redisOptions);

    this.queueConnection.on("error", () => {
      this.logger.warn("Commentary queue Redis connection error");
    });
    this.workerConnection.on("error", () => {
      this.logger.warn("Commentary worker Redis connection error");
    });

    this.queue = new Queue<CommentaryBallInput>(QUEUE_NAME, {
      connection: this.queueConnection,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 500 },
      },
    });

    this.worker = new Worker<CommentaryBallInput>(
      QUEUE_NAME,
      async (job) => {
        await this.commentary.processBallCommentary(job.data);
      },
      {
        connection: this.workerConnection,
        concurrency: WORKER_CONCURRENCY,
      },
    );

    this.worker.on("failed", (job, error) => {
      const reason =
        error instanceof Error ? error.message : "Unknown worker error";
      this.logger.warn(
        `Commentary job ${job?.id ?? "unknown"} failed: ${reason}`,
      );
    });
    this.worker.on("error", () => {
      this.logger.warn("Commentary worker encountered an error");
    });
  }

  async enqueueBall(ball: CommentaryBallInput): Promise<void> {
    if (!this.env.commentaryWorkerEnabled || !this.queue) {
      return;
    }

    const jobId = `commentary:${ball.matchId}:${ball.seq}`;
    try {
      await this.queue.add("generate", ball, {
        jobId,
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 500 },
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
      });
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "Unknown enqueue error";
      this.logger.warn(`Failed to enqueue ${jobId}: ${reason}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    const worker = this.worker;
    const queue = this.queue;
    const workerConn = this.workerConnection;
    const queueConn = this.queueConnection;

    this.worker = null;
    this.queue = null;
    this.workerConnection = null;
    this.queueConnection = null;

    if (worker) {
      await worker.close().catch(() => undefined);
    }
    if (queue) {
      await queue.close().catch(() => undefined);
    }
    if (workerConn) {
      await workerConn.quit().catch(() => {
        workerConn.disconnect();
      });
    }
    if (queueConn) {
      await queueConn.quit().catch(() => {
        queueConn.disconnect();
      });
    }
  }
}
