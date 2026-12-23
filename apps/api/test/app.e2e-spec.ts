/**
 * Boots the real AppModule against real PostgreSQL and Redis, using the same
 * HTTP pipeline as production (configureApp). Requires `pnpm infra:up` and
 * `pnpm db:deploy` locally; CI provides both as service containers.
 */
import 'reflect-metadata';
import { Controller, Get, Module, Query } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { paginationQuerySchema, type PaginationQuery } from '@hey/shared-validation';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { Paginated } from '../src/common/http/paginated';
import { ZodValidationPipe } from '../src/common/validation/zod-validation.pipe';
import { loadDotEnv } from '../src/config/env';
import { Public } from '../src/auth/auth-context';
import { PrismaService } from '../src/prisma/prisma.service';

const listQuery = paginationQuerySchema({
  sortableFields: ['name', 'createdAt'],
  defaultSort: { field: 'name', direction: 'asc' },
});

/** Test-only controller to exercise validation and pagination end to end. */
@Public()
@Controller('__test__/items')
class ProbeController {
  @Get()
  list(@Query(new ZodValidationPipe(listQuery)) query: PaginationQuery<'name' | 'createdAt'>) {
    return new Paginated([{ sort: query.sort }], {
      page: query.page,
      pageSize: query.pageSize,
      totalItems: 1,
    });
  }

  @Get('boom')
  boom(): never {
    throw new Error('internal detail: connection string postgresql://secret');
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe('API (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    loadDotEnv();
    process.env.LOG_LEVEL = 'silent';
    if (process.env.NODE_ENV === 'development') process.env.NODE_ENV = 'test';
    process.env.MAIL_TRANSPORT = 'memory';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, ProbeModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/v1/health reports ok with both dependencies up', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.dependencies.database.status).toBe('up');
    expect(res.body.data.dependencies.redis.status).toBe('up');
    expect(res.body.meta.requestId).toEqual(expect.any(String));
  });

  it('migrations created the Phase 0 tables', async () => {
    const tables = await app.get(PrismaService).$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`;
    const names = tables.map((t) => t.table_name);
    expect(names).toEqual(
      expect.arrayContaining(['organizations', 'users', 'user_sessions', 'system_settings']),
    );
  });

  it('echoes a safe caller request ID in header and body', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('X-Request-Id', 'e2e-trace-0001')
      .expect(200);
    expect(res.headers['x-request-id']).toBe('e2e-trace-0001');
    expect(res.body).toEqual({ data: { status: 'ok' }, meta: { requestId: 'e2e-trace-0001' } });
  });

  it('returns the error envelope for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/does-not-exist').expect(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: expect.any(String),
        details: [],
        requestId: expect.any(String),
      },
    });
  });

  it('validates query parameters with field-level details', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/__test__/items?pageSize=500&sort=password:asc')
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      'pageSize',
      'sort',
    ]);
  });

  it('returns paginated collections with pagination meta', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/__test__/items?page=1&pageSize=10&sort=createdAt:desc')
      .expect(200);
    expect(res.body.data).toEqual([{ sort: { field: 'createdAt', direction: 'desc' } }]);
    expect(res.body.meta.pagination).toEqual({
      page: 1,
      pageSize: 10,
      totalItems: 1,
      totalPages: 1,
    });
  });

  it('never leaks internal error details', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/__test__/items/boom').expect(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('postgresql://');
  });

  it('sets security headers and hides the framework', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/live');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('allows CORS only for allow-listed origins', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const denied = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(Object.keys(res.body.paths)).toContain('/api/v1/health');
  });
});
