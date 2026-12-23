import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import {
  ERROR_CODES,
  type ApiErrorBody,
  type ApiErrorResponse,
  type ErrorCode,
} from '@hey/shared-types';
import type { Request, Response } from 'express';
import { AppException } from './app-exception';
import { getRequestId } from './request-id';

const STATUS_TO_CODE: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ERROR_CODES.BAD_REQUEST,
  [HttpStatus.UNAUTHORIZED]: ERROR_CODES.UNAUTHENTICATED,
  [HttpStatus.FORBIDDEN]: ERROR_CODES.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ERROR_CODES.NOT_FOUND,
  [HttpStatus.CONFLICT]: ERROR_CODES.CONFLICT,
  [HttpStatus.PAYLOAD_TOO_LARGE]: ERROR_CODES.PAYLOAD_TOO_LARGE,
  [HttpStatus.TOO_MANY_REQUESTS]: ERROR_CODES.RATE_LIMITED,
  [HttpStatus.SERVICE_UNAVAILABLE]: ERROR_CODES.SERVICE_UNAVAILABLE,
};

const DEFAULT_MESSAGES: Partial<Record<ErrorCode, string>> = {
  [ERROR_CODES.BAD_REQUEST]: 'The request could not be processed.',
  [ERROR_CODES.UNAUTHENTICATED]: 'Please sign in to continue.',
  [ERROR_CODES.FORBIDDEN]: 'You do not have permission to perform this action.',
  [ERROR_CODES.NOT_FOUND]: 'The requested resource was not found.',
  [ERROR_CODES.CONFLICT]: 'The request conflicts with the current state of the resource.',
  [ERROR_CODES.PAYLOAD_TOO_LARGE]: 'The request is too large.',
  [ERROR_CODES.RATE_LIMITED]: 'Too many requests. Please wait and try again.',
  [ERROR_CODES.SERVICE_UNAVAILABLE]: 'The service is temporarily unavailable.',
  [ERROR_CODES.INTERNAL_ERROR]: 'Something went wrong. Please try again.',
};

type Mapped = { status: number; body: Omit<ApiErrorBody, 'requestId'>; logAsError: boolean };

/**
 * Converts every thrown error into the PRD error envelope. Stack traces and
 * database errors are logged server-side and never sent to the client.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request & { id?: unknown }>();
    const response = ctx.getResponse<Response>();
    const requestId = getRequestId(request);

    const { status, body, logAsError } = mapException(exception);

    if (logAsError) {
      this.logger.error(
        { err: exception, requestId, method: request.method, path: request.originalUrl },
        'Unhandled error',
      );
    }

    if (response.headersSent) return;
    const payload: ApiErrorResponse = { error: { ...body, requestId } };
    response.status(status).json(payload);
  }
}

export function mapException(exception: unknown): Mapped {
  if (exception instanceof AppException) {
    return {
      status: exception.status,
      body: { code: exception.code, message: exception.message, details: exception.details },
      logAsError: exception.status >= 500,
    };
  }

  if (exception instanceof ThrottlerException) {
    return simple(HttpStatus.TOO_MANY_REQUESTS, ERROR_CODES.RATE_LIMITED);
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const code =
      STATUS_TO_CODE[status] ??
      (status >= 500 ? ERROR_CODES.INTERNAL_ERROR : ERROR_CODES.BAD_REQUEST);
    // Nest's built-in exceptions carry framework-generated messages (e.g.
    // "Cannot GET /x"); keep ours consistent and safe instead.
    return simple(status, code);
  }

  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    if (exception.code === 'P2002')
      return simple(
        HttpStatus.CONFLICT,
        ERROR_CODES.CONFLICT,
        'A record with these values already exists.',
      );
    if (exception.code === 'P2025') return simple(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
    // Foreign-key failure: usually a referenced record outside the caller's
    // organization (composite tenant keys, ADR 003). Services validate first;
    // this is the safety net.
    if (exception.code === 'P2003') {
      return simple(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.BAD_REQUEST,
        'A referenced record does not exist.',
      );
    }
  }

  // Body-parser and similar middleware errors expose a 4xx status.
  if (isExposedHttpError(exception)) {
    const code = STATUS_TO_CODE[exception.status] ?? ERROR_CODES.BAD_REQUEST;
    return simple(exception.status, code);
  }

  return {
    ...simple(HttpStatus.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_ERROR),
    logAsError: true,
  };
}

function simple(status: number, code: ErrorCode, message?: string): Mapped {
  return {
    status,
    body: { code, message: message ?? DEFAULT_MESSAGES[code] ?? 'Request failed.', details: [] },
    logAsError: status >= 500,
  };
}

function isExposedHttpError(error: unknown): error is { status: number; expose: true } {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { status?: unknown; expose?: unknown };
  return (
    candidate.expose === true &&
    typeof candidate.status === 'number' &&
    candidate.status >= 400 &&
    candidate.status < 500
  );
}
