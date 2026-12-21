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
import { ChatService } from "./chat.service";

@Controller("matches")
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post(":id/chat")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard)
  async sendMessage(
    @Param("id") id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const message = await this.chat.sendMessage(id, req.user.sub, body);
    return { message };
  }

  @Get(":id/chat")
  getHistory(@Param("id") id: string, @Query("limit") limit?: string) {
    return this.chat.getHistory(id, limit);
  }
}
