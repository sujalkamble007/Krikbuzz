import {
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { JwtAuthGuard, Roles, RolesGuard } from "../auth";
import { RealtimeHubService } from "../realtime";
import { MatchesService } from "./matches.service";

@Controller("matches")
export class MatchesController {
  constructor(
    private readonly matches: MatchesService,
    private readonly realtimeHub: RealtimeHubService,
  ) {}

  @Get()
  listMatches() {
    return this.matches.listMatches();
  }

  @Get(":id/balls")
  getBallsSince(@Param("id") id: string, @Query("since") since?: string) {
    return this.matches.getBallsSince(id, since);
  }

  @Post(":id/simulate")
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async simulate(@Param("id") id: string) {
    const result = await this.matches.advanceDelivery(id, {
      enforceDueSlot: false,
    });
    if (!result.advanced) {
      throw new ConflictException("Match delivery is not ready to advance");
    }
    this.realtimeHub.broadcastBall(id, result.ball);
    return {
      ball: result.ball,
      roundRolledOver: result.roundRolledOver,
      inningsCompleted: result.inningsCompleted,
      overCompleted: result.overCompleted,
    };
  }
}
