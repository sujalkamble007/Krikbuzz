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
    response.status(statusCode).json({
      statusCode,
      message: resolveSafeMessage(exception, statusCode),
    });
  }
}
