import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, of } from 'rxjs';
import { Paginated } from './paginated';
import { ResponseEnvelopeInterceptor } from './response-envelope.interceptor';

function contextWithRequestId(id: string, raw = false): ExecutionContext {
  const handler = () => undefined;
  if (raw) Reflect.defineMetadata('hey:raw-response', true, handler);
  return {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ id }) }),
  } as unknown as ExecutionContext;
}

const handlerReturning = (value: unknown): CallHandler => ({ handle: () => of(value) });

describe('ResponseEnvelopeInterceptor', () => {
  const interceptor = new ResponseEnvelopeInterceptor(new Reflector());

  it('wraps plain results in { data, meta.requestId }', async () => {
    const result = await firstValueFrom(
      interceptor.intercept(contextWithRequestId('req-123'), handlerReturning({ ok: true })),
    );
    expect(result).toEqual({ data: { ok: true }, meta: { requestId: 'req-123' } });
  });

  it('moves pagination into meta', async () => {
    const page = new Paginated(['a', 'b'], { page: 2, pageSize: 2, totalItems: 5 });
    const result = await firstValueFrom(
      interceptor.intercept(contextWithRequestId('req-9'), handlerReturning(page)),
    );
    expect(result).toEqual({
      data: ['a', 'b'],
      meta: {
        requestId: 'req-9',
        pagination: { page: 2, pageSize: 2, totalItems: 5, totalPages: 3 },
      },
    });
  });

  it('leaves undefined (204) responses empty', async () => {
    const result = await firstValueFrom(
      interceptor.intercept(contextWithRequestId('x'), handlerReturning(undefined)),
    );
    expect(result).toBeUndefined();
  });

  it('skips handlers marked as raw', async () => {
    const result = await firstValueFrom(
      interceptor.intercept(contextWithRequestId('x', true), handlerReturning('raw-body')),
    );
    expect(result).toBe('raw-body');
  });
});

describe('Paginated', () => {
  it('reports zero pages for an empty collection', () => {
    expect(new Paginated([], { page: 1, pageSize: 25, totalItems: 0 }).pagination.totalPages).toBe(
      0,
    );
  });
});
