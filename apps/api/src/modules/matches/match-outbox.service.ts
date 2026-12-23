import {
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import {
  outboxRepository,
  type OutboxEvent,
  type PrismaClient,
} from "@krikbuzz/database";
import { z } from "zod";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import {
  CommentaryService,
  InningsSummaryService,
  toCommentaryInput,
} from "../ai";
import { PRISMA_CLIENT } from "../auth";
import { PredictionsService } from "../predictions";
import { PushService } from "../push/push.service";
import { OutboxRelayService, RealtimeHubService } from "../realtime";
import { ballEventPayloadSchema } from "../realtime/redis-pubsub-bus.service";
import {
  MATCH_OUTBOX_DESTINATIONS,
  type BallEventPayload,
} from "./matches.types";

type Destination =
  (typeof MATCH_OUTBOX_DESTINATIONS)[keyof typeof MATCH_OUTBOX_DESTINATIONS];

@Injectable()
export class MatchOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly relays = new Map<Destination, OutboxRelayService>();

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnvironment,
    @Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient,
    private readonly realtimeHub: RealtimeHubService,
    private readonly commentary: CommentaryService,
    private readonly summaries: InningsSummaryService,
    private readonly predictions: PredictionsService,
    private readonly push: PushService,
  ) {}

  onModuleInit(): void {
    this.register(MATCH_OUTBOX_DESTINATIONS.realtime, async (row) => {
      const ball = this.parseBall(row);
      await this.realtimeHub.publishCommittedBall(row.matchId, ball);
    });
    this.register(MATCH_OUTBOX_DESTINATIONS.settlement, async (row) => {
      const { overId } = z.object({ overId: z.string() }).parse(row.payload);
      const settled = await this.predictions.settleOver(overId);
      if (!settled.settled) throw new Error("Over settlement pending");
      const leaderboard = await this.predictions.getLeaderboard(
        row.matchId,
        String(settled.roundNo),
      );
      await this.realtimeHub.publishCommittedEvent(row.matchId, {
        type: "leaderboard",
        matchId: row.matchId,
        roundNo: settled.roundNo,
        entries: leaderboard.entries,
      });
    });
    this.register(MATCH_OUTBOX_DESTINATIONS.wicket, async (row) => {
      await this.push.sendWicket(this.parseBall(row));
    });
    if (this.env.commentaryWorkerEnabled) {
      this.register(MATCH_OUTBOX_DESTINATIONS.commentary, async (row) => {
        const item = await this.commentary.processBallCommentary(
          toCommentaryInput(this.parseBall(row)),
        );
        if (!item) throw new Error("Commentary ball unavailable");
        // A deterministic line is a valid terminal commentary result. The
        // live score must not keep retrying the same ball until an AI quota is
        // available: retries amplify 429s and can exhaust every provider key.
        // CommentaryService persists and broadcasts the fallback (and may
        // replace it only when a separate explicit AI retry is requested).
      });
      this.register(MATCH_OUTBOX_DESTINATIONS.innings, async (row) => {
        const { inningsId } = z
          .object({ inningsId: z.string() })
          .parse(row.payload);
        const item = await this.summaries.processCompletedInnings(inningsId);
        if (!item) throw new Error("Innings summary unavailable");
        await this.realtimeHub.publishCommittedEvent(row.matchId, {
          type: "summary",
          matchId: row.matchId,
          summary: item,
        });
      });
    }
    for (const relay of this.relays.values()) relay.start();
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(
      [...this.relays.values()].map((relay) => relay.stopAndWait()),
    );
    this.relays.clear();
  }

  onBallCommitted(ball: BallEventPayload): void {
    this.realtimeHub.broadcastCommittedBall(ball.matchId, ball);
    for (const relay of this.relays.values()) {
      relay.wake();
    }
  }

  private register(
    destination: Destination,
    handler: (row: OutboxEvent) => Promise<void>,
  ): void {
    const relay = new OutboxRelayService({
      prisma: this.prisma,
      outboxRepository,
      destinations: [destination],
      // v2 destinations are an explicit activation checkpoint. They survive restarts.
      shouldProcess: () => true,
      batchSize: destination === MATCH_OUTBOX_DESTINATIONS.commentary ? 3 : 1,
      concurrentHandlers: destination === MATCH_OUTBOX_DESTINATIONS.commentary,
      leaseDurationMs: 120_000,
      pollIntervalMs:
        destination === MATCH_OUTBOX_DESTINATIONS.realtime ? 1_000 : 5_000,
      maxAttempts: 10,
    });
    relay.registerHandler(destination, handler);
    this.relays.set(destination, relay);
  }

  private parseBall(row: OutboxEvent): BallEventPayload {
    const ball = ballEventPayloadSchema.parse(row.payload);
    if (ball.matchId !== row.matchId) throw new Error("Outbox match mismatch");
    return ball;
  }
}
