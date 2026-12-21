import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { JwtAuthGuard, type AuthenticatedRequest } from "../auth";
import { PredictionsService } from "./predictions.service";

@Controller("matches")
export class PredictionsController {
  constructor(private readonly predictions: PredictionsService) {}

  @Post(":id/predictions")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard)
  async submitPrediction(
    @Param("id") id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const prediction = await this.predictions.submitPrediction(
      id,
      req.user.sub,
      body,
    );
    return { prediction };
  }

  @Get(":id/leaderboard")
  getLeaderboard(@Param("id") id: string, @Query("roundNo") roundNo?: string) {
    return this.predictions.getLeaderboard(id, roundNo);
  }
}
