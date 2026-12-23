import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  JwtAuthGuard,
  Roles,
  RolesGuard,
  type AuthenticatedRequest,
} from "../auth";
import { PushService } from "./push.service";

@Controller("push")
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get("public-key")
  publicKey() {
    return this.push.publicKey();
  }

  @Post("subscriptions")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("fan")
  subscribe(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.push.subscribe(req.user.sub, body);
  }

  @Delete("subscriptions")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("fan")
  unsubscribe(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.push.unsubscribe(req.user.sub, body);
  }
}
