import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { JwtAuthGuard, Roles, RolesGuard } from "../auth";
import { MatchOutboxService } from "./match-outbox.service";
import { MatchesService } from "./matches.service";

@Controller("matches")
export class MatchesController {
  constructor(
    private readonly matches: MatchesService,
    private readonly outbox: MatchOutboxService,
    @Inject(APP_ENV) private readonly env: AppEnvironment,
  ) {}

  @Get()
  listMatches() {
    return this.matches.listMatches();
  }

  @Get(":id/balls")
  getBallsSince(@Param("id") id: string, @Query("since") since?: string) {
    return this.matches.getBallsSince(id, since);
  }

  @Get(":id/scorecard")
  getScorecard(@Param("id") id: string) {
    return this.matches.getScorecard(id);
  }

  @Post(":id/simulate")
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  async simulate(@Param("id") id: string) {
    if (!this.env.adminSimulationMatchIds.includes(id)) {
      throw new NotFoundException("Match not found");
    }
    const result = await this.matches.advanceDelivery(id, {
      enforceDueSlot: false,
    });
    if (!result.advanced) {
      throw new ConflictException("Match delivery is not ready to advance");
    }
    this.outbox.onBallCommitted(result.ball);

    return {
      ball: result.ball,
      roundRolledOver: result.roundRolledOver,
      inningsCompleted: result.inningsCompleted,
      overCompleted: result.overCompleted,
    };
  }

  @Post(":id/restart")
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  restart(@Param("id") id: string, @Body() body: unknown) {
    if (id !== "demo") {
      throw new NotFoundException("Match not found");
    }
    return this.matches.restartRound(id, body);
  }
}
