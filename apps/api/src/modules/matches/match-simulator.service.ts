import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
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
