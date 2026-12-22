import { Controller, Get, Param } from "@nestjs/common";
import { CommentaryService } from "./commentary.service";

@Controller("matches")
export class CommentaryController {
  constructor(private readonly commentary: CommentaryService) {}

  @Get(":id/commentary")
  getCommentary(@Param("id") id: string) {
    return this.commentary.getCommentaryForMatch(id);
  }
}
