import {
  Injectable,
  SetMetadata,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ApiSuccess } from '@hey/shared-types';
import { map, type Observable } from 'rxjs';
import { Paginated } from './paginated';
import { getRequestId } from './request-id';

const RAW_RESPONSE = 'hey:raw-response';

/** Opt a handler out of the envelope (file downloads, webhooks acknowledgements). */
export const RawResponse = () => SetMetadata(RAW_RESPONSE, true);

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const isRaw = this.reflector.getAllAndOverride<boolean>(RAW_RESPONSE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isRaw) return next.handle();

    const requestId = getRequestId(context.switchToHttp().getRequest<{ id?: unknown }>());

    return next.handle().pipe(
      map((result: unknown): ApiSuccess<unknown> | undefined => {
        if (result === undefined) return undefined; // 204 No Content
        if (result instanceof Paginated) {
          return { data: result.items, meta: { requestId, pagination: result.pagination } };
        }
        return { data: result, meta: { requestId } };
      }),
    );
  }
}
