import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from "@nestjs/common";
import Redis from "ioredis";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import type { BallEventPayload } from "../matches/matches.types";

export const REDIS_PUBSUB_CHANNEL = "krikbuzz:match:events";

const ballEventScoreSchema = z.object({
  runs: z.number(),
  wickets: z.number(),
  overs: z.string(),
  runRate: z.number().nullable(),
});

export const ballEventPayloadSchema = z.object({
  type: z.literal("ball"),
  seq: z.number().int().positive().safe(),
  matchId: z.string().min(1),
  roundNo: z.number(),
  innings: z.number(),
  over: z.number(),
  ball: z.number(),
  batRuns: z.number(),
  extraRuns: z.number(),
  extraType: z.enum(["wide", "no_ball", "bye", "leg_bye"]).nullable(),
  isLegal: z.boolean(),
  isWicket: z.boolean(),
  dismissalKind: z.string().nullable(),
  score: ballEventScoreSchema,
  createdAt: z.string(),
});

const summaryEventSchema = z.object({
  type: z.literal("summary"),
  matchId: z.string().min(1),
  summary: z.object({
    inningsId: z.string().min(1),
    roundNo: z.number().int().positive(),
    inningsNo: z.number().int().positive(),
    teamName: z.string().min(1),
    teamShortName: z.string().min(1),
    summary: z.string().min(1),
    highlights: z.array(z.string().min(1)).length(3),
    createdAt: z.string().datetime(),
    // A deterministic, database-grounded fallback is published when the AI
    // provider is unavailable. Keeping the event schema open to both sources
    // means an innings break is never held hostage by provider quotas.
    source: z.enum(["ai", "fallback"]),
  }),
});

const genericEventPayloadSchema = z
  .object({
    type: z.string().min(1),
  })
  .passthrough()
  .refine(
    (event) =>
      event.type !== "summary" || summaryEventSchema.safeParse(event).success,
    {
      message: "Invalid innings summary event",
    },
  );

export const pubSubEnvelopeSchema = z
  .discriminatedUnion("kind", [
    z.object({
      instanceId: z.string().min(1),
      kind: z.literal("ball"),
      matchId: z.string().min(1),
      payload: ballEventPayloadSchema,
    }),
    z.object({
      instanceId: z.string().min(1),
      kind: z.literal("event"),
      matchId: z.string().min(1),
      payload: genericEventPayloadSchema,
    }),
  ])
  .refine((env) => env.kind !== "ball" || env.matchId === env.payload.matchId, {
    message: "Ball matchId mismatch",
  })
  .refine(
    (env) =>
      env.kind !== "event" ||
      env.payload.type !== "summary" ||
      env.matchId === env.payload.matchId,
    {
      message: "Summary matchId mismatch",
    },
  );

export type PubSubEnvelope =
  | {
      instanceId: string;
      kind: "ball";
      matchId: string;
      payload: BallEventPayload;
    }
  | {
      instanceId: string;
      kind: "event";
      matchId: string;
      payload: { type: string; [key: string]: unknown };
    };

@Injectable()
export class RedisPubSubBusService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisPubSubBusService.name);
  private readonly instanceId = randomUUID();
  private readonly enabled: boolean;
  private readonly publisher: Redis;
  private readonly subscriber: Redis;
  private started = false;
  private subscribed = false;
  private subscribing = false;
  private destroyed = false;

  constructor(@Inject(APP_ENV) env: AppEnvironment) {
    this.enabled = env.redisPubSubEnabled;

    const options = {
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    };

    this.publisher = new Redis(env.redisUrl, options);
    this.subscriber = new Redis(env.redisUrl, options);

    // Prevent unhandled 'error' events from crashing the process or leaking Redis URLs.
    this.publisher.on("error", () => {});
    this.subscriber.on("error", () => {});
    this.subscriber.on("close", () => {
      this.subscribed = false;
    });
    this.subscriber.on("end", () => {
      this.subscribed = false;
    });
    this.subscriber.on("ready", () => {
      if (
        !this.started ||
        this.destroyed ||
        this.subscribed ||
        this.subscribing
      ) {
        return;
      }
      this.subscribing = true;
      void this.subscriber
        .subscribe(REDIS_PUBSUB_CHANNEL)
        .then(() => {
          if (!this.destroyed) {
            this.subscribed = true;
          }
        })
        .catch(() => {
          this.subscribed = false;
          this.logger.warn(
            "Redis Pub/Sub re-subscribe failed after reconnect; continuing with local delivery only",
          );
        })
        .finally(() => {
          this.subscribing = false;
        });
    });
  }

  getInstanceId(): string {
    return this.instanceId;
  }

  isReady(): boolean {
    return (
      this.enabled &&
      !this.destroyed &&
      this.subscribed &&
      this.subscriber.status === "ready"
    );
  }

  async start(onMessage: (envelope: PubSubEnvelope) => void): Promise<void> {
    if (!this.enabled || this.started || this.destroyed) {
      return;
    }
    this.started = true;

    this.subscriber.on("message", (channel: string, rawMessage: string) => {
      if (channel !== REDIS_PUBSUB_CHANNEL) {
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawMessage);
      } catch {
        this.logger.warn("Ignored malformed JSON on Redis Pub/Sub channel");
        return;
      }

      const validated = pubSubEnvelopeSchema.safeParse(parsedJson);
      if (!validated.success) {
        this.logger.warn(
          "Ignored invalid envelope schema on Redis Pub/Sub channel",
        );
        return;
      }

      const envelope = validated.data as PubSubEnvelope;

      // Ignore self-published messages to prevent echo duplicates.
      if (envelope.instanceId === this.instanceId) {
        return;
      }

      onMessage(envelope);
    });

    this.subscribing = true;
    try {
      if (this.subscriber.status === "wait") {
        await this.subscriber.connect();
      }
      await this.subscriber.subscribe(REDIS_PUBSUB_CHANNEL);
      this.subscribed = true;
    } catch {
      this.subscribed = false;
      this.logger.warn(
        "Redis Pub/Sub subscriber unavailable; continuing with local delivery only",
      );
    } finally {
      this.subscribing = false;
    }
  }

  async publishBall(
    matchId: string,
    payload: BallEventPayload,
    reliable = false,
  ): Promise<void> {
    await this.publishEnvelope(
      {
        instanceId: this.instanceId,
        kind: "ball",
        matchId,
        payload,
      },
      reliable,
    );
  }

  async publishEvent(
    matchId: string,
    payload: { type: string; [key: string]: unknown },
    reliable = false,
  ): Promise<void> {
    await this.publishEnvelope(
      {
        instanceId: this.instanceId,
        kind: "event",
        matchId,
        payload,
      },
      reliable,
    );
  }

  async onModuleDestroy(): Promise<void> {
    this.destroyed = true;
    this.subscribed = false;

    if (this.subscriber.status !== "end" && this.subscriber.status !== "wait") {
      try {
        await this.subscriber.unsubscribe(REDIS_PUBSUB_CHANNEL);
      } catch {
        // Ignore unsubscribe errors during shutdown.
      }
    }

    await Promise.all([
      this.closeClient(this.subscriber),
      this.closeClient(this.publisher),
    ]);
  }

  private async publishEnvelope(
    envelope: PubSubEnvelope,
    reliable = false,
  ): Promise<void> {
    if (!this.enabled || this.destroyed) {
      return;
    }

    try {
      if (this.publisher.status === "wait") {
        await this.publisher.connect();
      }
      await this.publisher.publish(
        REDIS_PUBSUB_CHANNEL,
        JSON.stringify(envelope),
      );
    } catch {
      this.logger.warn(
        "Redis Pub/Sub publish failed; local delivery unaffected",
      );
      if (reliable) throw new Error("Redis event publication unavailable");
    }
  }

  private async closeClient(client: Redis): Promise<void> {
    try {
      if (client.status === "end" || client.status === "wait") {
        client.disconnect();
        return;
      }
      await client.quit();
    } catch {
      client.disconnect();
    }
  }
}
