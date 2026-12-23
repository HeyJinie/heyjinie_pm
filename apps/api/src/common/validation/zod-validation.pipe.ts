import { Injectable, type PipeTransform } from '@nestjs/common';
import { zodIssuesToDetails } from '@hey/shared-validation';
import type { z } from 'zod';
import { AppException } from '../http/app-exception';

/**
 * Validates and transforms a request part with a Zod schema.
 *
 * Usage: `@Query(new ZodValidationPipe(listTicketsQuery)) query: ListTicketsQuery`
 *
 * Schemas live in @hey/shared-validation when the web app needs the same rules.
 */
@Injectable()
export class ZodValidationPipe<TSchema extends z.ZodType> implements PipeTransform<
  unknown,
  z.output<TSchema>
> {
  constructor(private readonly schema: TSchema) {}

  transform(value: unknown): z.output<TSchema> {
    const result = this.schema.safeParse(value);
    if (!result.success) throw AppException.validation(zodIssuesToDetails(result.error));
    return result.data;
  }
}
