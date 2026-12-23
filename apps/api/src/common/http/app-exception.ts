import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type ApiErrorDetail, type ErrorCode } from '@hey/shared-types';

/**
 * Domain-level error with a stable machine-readable code. Services throw this;
 * the global exception filter turns it into the error envelope.
 */
export class AppException extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    /** HTTP status code; use HttpStatus constants. */
    public readonly status: number,
    public readonly details: ApiErrorDetail[] = [],
  ) {
    super(message);
    this.name = 'AppException';
  }

  static validation(details: ApiErrorDetail[], message = 'Please check the submitted fields.') {
    return new AppException(ERROR_CODES.VALIDATION_ERROR, message, HttpStatus.BAD_REQUEST, details);
  }

  static notFound(message = 'The requested resource was not found.') {
    return new AppException(ERROR_CODES.NOT_FOUND, message, HttpStatus.NOT_FOUND);
  }

  static forbidden(message = 'You do not have permission to perform this action.') {
    return new AppException(ERROR_CODES.FORBIDDEN, message, HttpStatus.FORBIDDEN);
  }

  static unauthenticated(message = 'Please sign in to continue.') {
    return new AppException(ERROR_CODES.UNAUTHENTICATED, message, HttpStatus.UNAUTHORIZED);
  }

  static conflict(message: string, details: ApiErrorDetail[] = []) {
    return new AppException(ERROR_CODES.CONFLICT, message, HttpStatus.CONFLICT, details);
  }

  static unavailable(message: string) {
    return new AppException(
      ERROR_CODES.SERVICE_UNAVAILABLE,
      message,
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}
