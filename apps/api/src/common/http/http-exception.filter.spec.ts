import {
  BadRequestException,
  ForbiddenException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import { AppException } from './app-exception';
import { mapException } from './http-exception.filter';

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('db detail that must not leak', {
    code,
    clientVersion: 'test',
  });
}

describe('mapException', () => {
  it('passes AppException code, message and details through', () => {
    const mapped = mapException(AppException.validation([{ path: 'title', message: 'Required' }]));
    expect(mapped.status).toBe(HttpStatus.BAD_REQUEST);
    expect(mapped.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Please check the submitted fields.',
      details: [{ path: 'title', message: 'Required' }],
    });
    expect(mapped.logAsError).toBe(false);
  });

  it.each([
    [new NotFoundException('Cannot GET /secret-internal-path'), 404, 'NOT_FOUND'],
    [new ForbiddenException(), 403, 'FORBIDDEN'],
    [new BadRequestException(), 400, 'BAD_REQUEST'],
    [new ThrottlerException(), 429, 'RATE_LIMITED'],
  ])('maps %p to %i %s with a safe message', (error, status, code) => {
    const mapped = mapException(error);
    expect(mapped.status).toBe(status);
    expect(mapped.body.code).toBe(code);
    expect(mapped.body.message).not.toContain('secret-internal-path');
  });

  it('maps Prisma unique violations to CONFLICT without leaking driver text', () => {
    const mapped = mapException(prismaError('P2002'));
    expect(mapped.status).toBe(409);
    expect(mapped.body.code).toBe('CONFLICT');
    expect(mapped.body.message).not.toContain('db detail');
  });

  it('maps Prisma record-not-found to NOT_FOUND', () => {
    expect(mapException(prismaError('P2025')).status).toBe(404);
  });

  it('maps exposed middleware errors such as oversized bodies', () => {
    const mapped = mapException(
      Object.assign(new Error('request entity too large'), { status: 413, expose: true }),
    );
    expect(mapped.status).toBe(413);
    expect(mapped.body.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('hides unknown errors behind INTERNAL_ERROR and flags them for logging', () => {
    const mapped = mapException(new Error('connect ECONNREFUSED 10.0.0.5:5432 password=hunter2'));
    expect(mapped.status).toBe(500);
    expect(mapped.body.code).toBe('INTERNAL_ERROR');
    expect(mapped.body.message).not.toMatch(/ECONNREFUSED|hunter2/);
    expect(mapped.logAsError).toBe(true);
  });
});
