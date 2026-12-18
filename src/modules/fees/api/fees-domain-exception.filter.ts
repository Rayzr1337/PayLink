import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  BusinessRuleError,
  DomainError,
  ForbiddenError,
  IdempotencyConflictError,
  NotFoundError,
} from '../../../shared/errors';
import {
  InvalidFeeWindowError,
  UnknownBillerFeeRuleError,
} from '../domain/fee-calculator';

@Catch(DomainError)
export class FeesDomainExceptionFilter implements ExceptionFilter {
  catch(exception: DomainError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (
      exception instanceof NotFoundError ||
      exception instanceof UnknownBillerFeeRuleError
    ) {
      response.status(HttpStatus.NOT_FOUND).json({
        statusCode: HttpStatus.NOT_FOUND,
        code: exception.code,
        reason: exception.message,
        message: exception.message,
      });
      return;
    }

    if (exception instanceof ForbiddenError) {
      response.status(HttpStatus.FORBIDDEN).json({
        statusCode: HttpStatus.FORBIDDEN,
        code: exception.code,
        reason: exception.message,
        message: exception.message,
      });
      return;
    }

    if (exception instanceof IdempotencyConflictError) {
      response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        code: exception.code,
        reason: exception.message,
        message: exception.message,
      });
      return;
    }

    if (exception instanceof BusinessRuleError) {
      response.status(HttpStatus.UNPROCESSABLE_ENTITY).json({
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        code: exception.code,
        rule: exception.rule,
        reason: exception.reason,
        message: exception.message,
      });
      return;
    }

    const status =
      exception instanceof InvalidFeeWindowError
        ? HttpStatus.UNPROCESSABLE_ENTITY
        : HttpStatus.UNPROCESSABLE_ENTITY;

    response.status(status).json({
      statusCode: status,
      code: exception.code,
      reason: exception.message,
      message: exception.message,
    });
  }
}
