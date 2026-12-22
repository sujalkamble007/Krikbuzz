import {
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { CommentaryQueueService, toCommentaryInput } from "../ai";
import { JwtAuthGuard, Roles, RolesGuard } from "../auth";
import { PredictionsService } from "../predictions";
import { RealtimeHubService } from "../realtime";
import { MatchesService } from "./matches.service";

@Controller("matches")
export class MatchesController {
  private readonly logger = new Logger(MatchesController.name);

  constructor(
    private readonly matches: MatchesService,
    private readonly realtimeHub: RealtimeHubService,
    private readonly predictions: PredictionsService,
    private readonly commentaryQueue: CommentaryQueueService,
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
    void this.commentaryQueue.enqueueBall(toCommentaryInput(result.ball));

    if (result.closedOverId !== null) {
      try {
        const settled = await this.predictions.settleOver(result.closedOverId);
        if (settled.settled) {
          const leaderboard = await this.predictions.getLeaderboard(
            id,
            String(settled.roundNo),
          );
          this.realtimeHub.broadcastEvent(id, {
            type: "leaderboard",
            matchId: id,
            roundNo: settled.roundNo,
            entries: leaderboard.entries,
          });
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unknown settlement error";
        this.logger.warn(
          `Over settlement failed for ${result.closedOverId}: ${message}`,
        );
      }
    }

    return {
      ball: result.ball,
      roundRolledOver: result.roundRolledOver,
      inningsCompleted: result.inningsCompleted,
      overCompleted: result.overCompleted,
    };
  }
}
