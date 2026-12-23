import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { STATUS_CODES } from "node:http";
import type { Response } from "express";

const SAFE_CLIENT_ERROR_STATUSES = new Set<number>([
  HttpStatus.CONFLICT,
  HttpStatus.UNPROCESSABLE_ENTITY,
  HttpStatus.TOO_MANY_REQUESTS,
]);

function resolveSafeMessage(exception: unknown, statusCode: number): string {
  const fallback = STATUS_CODES[statusCode] ?? "Request failed";
  if (
    statusCode < 500 &&
    SAFE_CLIENT_ERROR_STATUSES.has(statusCode) &&
    exception instanceof HttpException
  ) {
    const candidate = exception.message;
    if (
      typeof candidate === "string" &&
      candidate.length > 0 &&
      candidate.length <= 160 &&
      !/[\r\n]/.test(candidate)
    ) {
      return candidate;
    }
  }
  return fallback;
}

function resolveQuotaDetails(
  exception: unknown,
  statusCode: number,
): Record<string, unknown> | null {
  if (
    statusCode !== HttpStatus.SERVICE_UNAVAILABLE ||
    !(exception instanceof HttpException)
  ) {
    return null;
  }
  const response = exception.getResponse();
  if (typeof response !== "object" || response === null) return null;
  const value = response as Record<string, unknown>;
  if (
    value.code !== "AI_QUOTA_EXHAUSTED" ||
    typeof value.message !== "string" ||
    typeof value.retryAt !== "string" ||
    typeof value.retryAfterSeconds !== "number"
  ) {
    return null;
  }
  return {
    code: value.code,
    message: value.message,
    retryAt: value.retryAt,
    retryAfterSeconds: Math.max(1, Math.ceil(value.retryAfterSeconds)),
  };
}

@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(SafeExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) return;
    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    // Mask 5xx errors and only expose short single-line messages for intentional 409/422/429 errors.
    if (statusCode >= 500)
      this.logger.error("Request failed with status " + statusCode);
    const quotaDetails = resolveQuotaDetails(exception, statusCode);
    response.status(statusCode).json({
      statusCode,
      ...(quotaDetails ?? {
        message: resolveSafeMessage(exception, statusCode),
      }),
    });
  }
}
