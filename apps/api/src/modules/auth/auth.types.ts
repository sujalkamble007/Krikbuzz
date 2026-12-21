import type { Request } from "express";

export type UserRole = "fan" | "admin";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface AuthenticatedRequest extends Request {
  user: JwtPayload;
}

export interface LoginRateLimiter {
  consume(key: string): Promise<boolean> | boolean;
  reset?(key?: string): void;
}

export const PRISMA_CLIENT = Symbol("PRISMA_CLIENT");
export const LOGIN_RATE_LIMITER = Symbol("LOGIN_RATE_LIMITER");
