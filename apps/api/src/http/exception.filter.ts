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
    // Avoid serializing exception messages that may contain credentials or user input.
    if (statusCode >= 500)
      this.logger.error("Request failed with status " + statusCode);
    response.status(statusCode).json({
      statusCode,
      message: STATUS_CODES[statusCode] ?? "Request failed",
    });
  }
}
