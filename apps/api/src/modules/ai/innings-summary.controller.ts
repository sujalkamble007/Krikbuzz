import { Controller, Get, Param } from "@nestjs/common";
import { InningsSummaryService } from "./innings-summary.service";

@Controller("matches")
export class InningsSummaryController {
  constructor(private readonly inningsSummaryService: InningsSummaryService) {}

  @Get(":id/summaries")
  getSummaries(@Param("id") id: string) {
    return this.inningsSummaryService.getSummariesForMatch(id);
  }
}
