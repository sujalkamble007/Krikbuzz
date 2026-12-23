import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import type { AuthenticatedRequest } from "./auth.types";
import { Roles } from "./roles.decorator";
import { RolesGuard } from "./roles.guard";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("signup")
  @HttpCode(HttpStatus.CREATED)
  signup(@Body() body: unknown) {
    return this.auth.signup(body);
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  login(@Body() body: unknown, @Req() req: Request) {
    const clientIp = req.ip ?? req.socket.remoteAddress ?? "unknown";
    return this.auth.login(body, clientIp);
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  me(@Req() req: AuthenticatedRequest) {
    return this.auth.getMe(req.user.sub);
  }

  @Post("admin/provision")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  provisionAdmin(
    @Body() body: unknown,
    @Headers("x-admin-provision-secret") secret: string | string[] | undefined,
  ) {
    const providedSecret = typeof secret === "string" ? secret : undefined;
    return this.auth.provisionAdmin(body, providedSecret);
  }

  @Get("admin/ping")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin")
  adminPing() {
    return { status: "ok", role: "admin" as const };
  }
}
