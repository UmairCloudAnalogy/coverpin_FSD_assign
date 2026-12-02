import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import type { ApiErrorBody } from '@coverpin/shared';
import { DomainError } from '../errors/domain.error';

interface MappedError {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

/**
 * Centralised error handling. Maps domain errors, HTTP exceptions, validation
 * failures and Prisma errors to a uniform JSON error body. Unexpected errors
 * are logged with stack traces and returned as a generic 500 (no internals leaked).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const mapped = this.map(exception);

    if (mapped.statusCode >= 500) {
      this.logger.error(
        `${req.method} ${req.originalUrl} -> ${mapped.statusCode}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    } else {
      this.logger.warn(
        `${req.method} ${req.originalUrl} -> ${mapped.statusCode} ${mapped.code}: ${mapped.message}`,
      );
    }

    const body: ApiErrorBody = {
      success: false,
      error: { ...mapped, path: req.originalUrl, timestamp: new Date().toISOString() },
    };
    res.status(mapped.statusCode).json(body);
  }

  private map(exception: unknown): MappedError {
    if (exception instanceof DomainError) {
      return {
        statusCode: exception.httpStatus,
        code: exception.code,
        message: exception.message,
        details: exception.details,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const raw =
        typeof response === 'object' && response !== null
          ? (response as Record<string, unknown>)
          : {};
      const messages = raw.message;
      if (status === HttpStatus.BAD_REQUEST && Array.isArray(messages)) {
        return {
          statusCode: status,
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: messages,
        };
      }
      return {
        statusCode: status,
        code: (raw.code as string) ?? HttpStatus[status] ?? 'HTTP_ERROR',
        message: typeof messages === 'string' ? messages : exception.message,
        details: raw.details,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002':
          return {
            statusCode: 409,
            code: 'UNIQUE_CONSTRAINT',
            message: 'A record with these values already exists',
            details: exception.meta,
          };
        case 'P2003':
          return {
            statusCode: 409,
            code: 'FOREIGN_KEY_CONSTRAINT',
            message: 'Operation violates a relationship constraint',
            details: exception.meta,
          };
        case 'P2025':
          return { statusCode: 404, code: 'NOT_FOUND', message: 'Record not found' };
      }
    }

    return { statusCode: 500, code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' };
  }
}
