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
  NotFoundError,
} from '../../../shared/errors';

@Catch(DomainError)
export class AccountSupportExceptionFilter implements ExceptionFilter {
  catch(exception: DomainError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const statusCode =
      exception instanceof NotFoundError
        ? HttpStatus.NOT_FOUND
        : exception instanceof ForbiddenError
          ? HttpStatus.FORBIDDEN
          : HttpStatus.UNPROCESSABLE_ENTITY;

    response.status(statusCode).json({
      statusCode,
      code: exception.code,
      message: exception.message,
      ...(exception instanceof BusinessRuleError
        ? { rule: exception.rule, reason: exception.reason }
        : {}),
    });
  }
}
