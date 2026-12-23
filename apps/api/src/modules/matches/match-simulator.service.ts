import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { MatchOutboxService } from "./match-outbox.service";
import { MatchesService } from "./matches.service";

@Injectable()
export class MatchSimulatorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MatchSimulatorService.name);
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnvironment,
    private readonly matches: MatchesService,
    private readonly outbox: MatchOutboxService,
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
    let nextDueAt = Date.now() + this.env.simulatorIntervalMs;
    try {
      const result = await this.matches.advanceDelivery("demo", {
        enforceDueSlot: true,
      });
      if (result.advanced) {
        nextDueAt =
          new Date(result.ball.createdAt).getTime() +
          this.env.simulatorIntervalMs;
        this.outbox.onBallCommitted(result.ball);
      } else {
        nextDueAt = result.nextDueAt.getTime();
      }
    } catch {
      this.logger.warn("Simulator tick failed for demo");
      nextDueAt = Date.now() + this.env.simulatorIntervalMs;
    } finally {
      // Use the persisted due time; database round-trips must not accumulate in the interval.
      this.scheduleNext(Math.max(1, nextDueAt - Date.now()));
    }
  }
}
