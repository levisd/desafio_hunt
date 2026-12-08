
import {
  ArgumentsHost,
  Catch,
  HttpException,
} from '@nestjs/common';

import { BaseExceptionFilter } from '@nestjs/core';

import { reservationConflicts } from './metrics';

const conflictCodes = new Set([
  'SEAT_UNAVAILABLE',
  'IDEMPOTENCY_KEY_IN_PROGRESS',
  'IDEMPOTENCY_KEY_REUSED',
  'VERSION_MISMATCH',
  'PRECONDITION_REQUIRED',
]);

@Catch(HttpException)
export class ConflictMetricsFilter extends BaseExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const response = exception.getResponse();

    if (
      typeof response === 'object' &&
      response !== null &&
      'code' in response &&
      typeof response.code === 'string' &&
      conflictCodes.has(response.code)
    ) {
      reservationConflicts.inc({
        code: response.code,
      });
    }

    super.catch(exception, host);
  }
}
