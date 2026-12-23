import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
} from "@nestjs/common";
import { parseSeqCursor } from "@krikbuzz/database";
import { CommentaryService } from "./commentary.service";

@Controller("matches")
export class CommentaryController {
  constructor(private readonly commentary: CommentaryService) {}

  @Get(":id/commentary")
  getCommentary(@Param("id") id: string, @Query("since") sinceRaw?: string) {
    let since: number | undefined;
    if (sinceRaw !== undefined && sinceRaw !== "") {
      try {
        const parsed = parseSeqCursor(sinceRaw);
        if (parsed > BigInt(Number.MAX_SAFE_INTEGER)) {
          throw new Error("Cursor exceeds safe integer range");
        }
        since = Number(parsed);
      } catch {
        throw new BadRequestException("Invalid since cursor");
      }
    }

    return this.commentary.getCommentaryForMatch(id, since);
  }
}
