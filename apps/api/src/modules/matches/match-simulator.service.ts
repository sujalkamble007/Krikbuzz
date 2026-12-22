import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { CommentaryQueueService, toCommentaryInput } from "../ai";
import { PredictionsService } from "../predictions";
import { RealtimeHubService } from "../realtime";
import { MatchesService } from "./matches.service";

@Injectable()
export class MatchSimulatorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MatchSimulatorService.name);
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnvironment,
    private readonly matches: MatchesService,
    private readonly realtimeHub: RealtimeHubService,
    private readonly predictions: PredictionsService,
    private readonly commentaryQueue: CommentaryQueueService,
  ) {}

  onModuleInit(): void {
    if (!this.env.simulatorEnabled) {
      return;
    }
    this.stopped = false;
    this.scheduleNext(this.env.simulatorIntervalMs);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNext(delayMs: number): void {
    if (this.stopped) {
      return;
    }
    this.timer = setTimeout(() => {
      void this.tick();
    }, delayMs);
    this.timer.unref?.();
  }

  private async tick(): Promise<void> {
    if (this.stopped) {
      return;
    }
    try {
      const result = await this.matches.advanceDelivery("demo", {
        enforceDueSlot: true,
      });
      if (result.advanced) {
        this.realtimeHub.broadcastBall("demo", result.ball);
        void this.commentaryQueue.enqueueBall(toCommentaryInput(result.ball));

        if (result.closedOverId !== null) {
          try {
            const settled = await this.predictions.settleOver(
              result.closedOverId,
            );
            if (settled.settled) {
              const leaderboard = await this.predictions.getLeaderboard(
                "demo",
                String(settled.roundNo),
              );
              this.realtimeHub.broadcastEvent("demo", {
                type: "leaderboard",
                matchId: "demo",
                roundNo: settled.roundNo,
                entries: leaderboard.entries,
              });
            }
          } catch (error) {
            const message =
              error instanceof Error
                ? error.message
                : "Unknown settlement error";
            this.logger.warn(
              `Over settlement failed for ${result.closedOverId}: ${message}`,
            );
          }
        }
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown simulator error";
      this.logger.warn(`Simulator tick failed for demo: ${message}`);
    } finally {
      this.scheduleNext(this.env.simulatorIntervalMs);
    }
  }
}
