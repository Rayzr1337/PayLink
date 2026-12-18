import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import {
  BusinessRuleError,
  ForbiddenError,
  NotFoundError,
} from '../../../shared/errors';
import { InvalidSettlementCsvError } from '../domain/settlement-csv.parser';

type ReconciliationApiError =
  | NotFoundError
  | ForbiddenError
  | BusinessRuleError
  | InvalidSettlementCsvError;

@Catch(NotFoundError, ForbiddenError, BusinessRuleError, InvalidSettlementCsvError)
export class ReconciliationExceptionFilter implements ExceptionFilter {
  catch(exception: ReconciliationApiError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const statusCode =
      exception instanceof NotFoundError
        ? 404
        : exception instanceof ForbiddenError
          ? 403
          : 422;

    response.status(statusCode).json({
      statusCode,
      code: exception.code,
      message: exception.message,
    });
  }
}
