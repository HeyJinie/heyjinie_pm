import { describe, expect, it } from 'vitest';
import { ApiError, parseApiResponse } from './api-client';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('parseApiResponse', () => {
  it('unwraps the success envelope', async () => {
    const result = await parseApiResponse<{ id: string }>(
      json(200, { data: { id: '1' }, meta: { requestId: 'r1' } }),
    );
    expect(result).toEqual({ status: 200, data: { id: '1' }, meta: { requestId: 'r1' } });
  });

  it('throws ApiError with envelope fields', async () => {
    const promise = parseApiResponse(
      json(403, {
        error: { code: 'FORBIDDEN', message: 'No access', details: [], requestId: 'r2' },
      }),
    );
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await expect(promise).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
      requestId: 'r2',
    });
  });

  it('accepts allow-listed non-2xx statuses with a success envelope', async () => {
    const result = await parseApiResponse(
      json(503, { data: { status: 'degraded' }, meta: { requestId: 'r3' } }),
      [503],
    );
    expect(result.status).toBe(503);
  });

  it('handles non-JSON gateway errors', async () => {
    await expect(
      parseApiResponse(new Response('Bad Gateway', { status: 502 })),
    ).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });
});
