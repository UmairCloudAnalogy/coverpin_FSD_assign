import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map, Observable } from 'rxjs';
import type { ApiResponse } from '@coverpin/shared';
import { Paginated } from '../dto/pagination.dto';

/** Wraps every successful response in a consistent `{ success, data, meta? }` envelope. */
@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<
  T,
  ApiResponse<unknown> | undefined
> {
  intercept(
    _ctx: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiResponse<unknown> | undefined> {
    return next.handle().pipe(
      map((body) => {
        if (body === undefined) return undefined; // 204 No Content
        if (body instanceof Paginated) return { success: true, data: body.items, meta: body.meta };
        return { success: true, data: body };
      }),
    );
  }
}
