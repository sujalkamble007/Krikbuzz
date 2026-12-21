import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Dependencies } from "../infrastructure/dependencies";

@Controller()
export class HealthController {
  constructor(private readonly dependencies: Dependencies) {}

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
}
