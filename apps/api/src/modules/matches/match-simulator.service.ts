import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { MatchesService } from "./matches.service";

@Injectable()
export class MatchSimulatorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MatchSimulatorService.name);
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnvironment,
    private readonly matches: MatchesService,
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
      await this.matches.advanceDelivery("demo", { enforceDueSlot: true });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown simulator error";
      this.logger.warn(`Simulator tick failed for demo: ${message}`);
    } finally {
      this.scheduleNext(this.env.simulatorIntervalMs);
    }
  }
}
