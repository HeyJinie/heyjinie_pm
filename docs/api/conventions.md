# API conventions

Base path `/api/v1`. OpenAPI: `/api/docs` (UI) and `/api/docs-json`, enabled outside production by default (`SWAGGER_ENABLED`).

## Envelope

Success:

```json
{ "data": { "id": "…" }, "meta": { "requestId": "3e055a2a-…" } }
```

Collection:

```json
{
  "data": [{ "id": "…" }],
  "meta": {
    "requestId": "…",
    "pagination": { "page": 1, "pageSize": 25, "totalItems": 42, "totalPages": 2 }
  }
}
```

Error:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted fields.",
    "details": [{ "path": "pageSize", "message": "Too big: expected number to be <=100", "code": "too_big" }],
    "requestId": "…"
  }
}
```

`204 No Content` responses have no body.

## Error codes

Defined in `packages/shared-types/src/api.ts`.

| Code | HTTP | When |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Input failed schema validation. `details` lists the fields. |
| `BAD_REQUEST` | 400 | Malformed request that is not a field error |
| `UNAUTHENTICATED` | 401 | No valid session |
| `FORBIDDEN` | 403 | Authenticated but not allowed, or a CSRF failure |
| `NOT_FOUND` | 404 | Missing, or not visible to the caller. Use 404 rather than 403 when revealing that a resource exists would itself leak information. |
| `CONFLICT` | 409 | Unique violation or a state conflict |
| `PAYLOAD_TOO_LARGE` | 413 | Body or upload over the limit |
| `RATE_LIMITED` | 429 | Throttled |
| `SERVICE_UNAVAILABLE` | 503 | A dependency is down |
| `INTERNAL_ERROR` | 500 | Anything unexpected. Details go to the logs only. |

Messages are written for end users. Stack traces, SQL and driver errors are never returned.

## Writing an endpoint

```ts
const listQuery = paginationQuerySchema({
  sortableFields: ['updatedAt', 'createdAt', 'title'],
  defaultSort: { field: 'updatedAt', direction: 'desc' },
});

@Get()
async list(@Query(new ZodValidationPipe(listQuery)) query: PaginationQuery<'updatedAt' | 'createdAt' | 'title'>) {
  const [items, totalItems] = await this.service.list(query);
  return new Paginated(items, { page: query.page, pageSize: query.pageSize, totalItems });
}
```

- Throw `AppException` (`AppException.notFound()`, `.forbidden()`, `.conflict(msg)`, `.validation(details)`) for expected failures. Nest's built-in HTTP exceptions are mapped too, but with generic messages.
- Return plain objects or a `Paginated`. The interceptor adds the envelope. Use `@RawResponse()` only for downloads and webhook acknowledgements.

## Pagination, sorting and filtering

- `page` starts at 1. `pageSize` defaults to 25, with a maximum of 100.
- `sort=field:direction`. Only allow-listed fields are accepted, so clients cannot sort by arbitrary columns.
- Filters are explicit query parameters validated by Zod, for example `?projectId=<uuid>&status=IN_PROGRESS`.

## Request IDs

Send `X-Request-Id` (8–128 characters from `[A-Za-z0-9._-]`) to correlate a request across services. Otherwise the API generates one. The ID is returned in the `X-Request-Id` header and in `meta.requestId` or `error.requestId`, and it appears in every log line for that request.

## Health

| Endpoint | Meaning |
| --- | --- |
| `GET /api/v1/health` | Readiness. Returns `200` when PostgreSQL and Redis are both up, otherwise `503`. The body still carries the report. |
| `GET /api/v1/health/live` | Liveness. The process is running. |

Health endpoints are not rate-limited and are not access-logged.
