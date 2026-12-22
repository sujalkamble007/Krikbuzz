import {
  Controller,
  Get,
  Header,
  type OnModuleDestroy,
  ServiceUnavailableException,
} from "@nestjs/common";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { Dependencies } from "../infrastructure/dependencies";
import { RealtimeHubService } from "../modules/realtime/realtime-hub.service";

@Controller()
export class HealthController implements OnModuleDestroy {
  private readonly eventLoopHistogram = monitorEventLoopDelay({
    resolution: 20,
  });

  constructor(
    private readonly dependencies: Dependencies,
    private readonly realtimeHub: RealtimeHubService,
  ) {
    this.eventLoopHistogram.enable();
  }

  onModuleDestroy(): void {
    this.eventLoopHistogram.disable();
  }

  @Get("health")
  @Header("Cache-Control", "no-store")
  health() {
    return { status: "ok" };
  }

  @Get("ready")
  @Header("Cache-Control", "no-store")
  async ready() {
    try {
      await this.dependencies.check();
      return { status: "ok" };
    } catch {
      throw new ServiceUnavailableException();
    }
  }

  @Get("metrics")
  @Header("Cache-Control", "no-store")
  metrics() {
    const stats = this.realtimeHub.getStats();
    const meanNs = this.eventLoopHistogram.mean;
    const eventLoopLagMs =
      Number.isFinite(meanNs) && meanNs > 0
        ? Number((meanNs / 1e6).toFixed(2))
        : 0;

    return {
      uptimeSec: Math.floor(process.uptime()),
      memoryRssBytes: process.memoryUsage().rss,
      eventLoopLagMs,
      realtime: {
        totalClients: stats.totalClients,
        rooms: stats.rooms,
        pubsubReady: this.realtimeHub.isPubSubReady(),
      },
    };
  }
}
