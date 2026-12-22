import { Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import { AskService } from "./ask.service";

@Controller("matches")
export class AskController {
  constructor(private readonly askService: AskService) {}

  @Post(":id/ask")
  @HttpCode(200)
  ask(@Param("id") id: string, @Body() body: unknown) {
    return this.askService.answerQuestion(id, body);
  }
}
