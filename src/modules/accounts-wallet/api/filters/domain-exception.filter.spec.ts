import type { ArgumentsHost } from '@nestjs/common';
import {
  BusinessRuleError,
  ForbiddenError,
  IdempotencyConflictError,
  InsufficientFundsError,
  InvalidTransitionError,
  NotFoundError,
  DomainError,
} from '../../../../shared/errors';
import { DomainExceptionFilter } from './domain-exception.filter';

describe('DomainExceptionFilter', () => {
  function invoke(error: DomainError) {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({ getResponse: () => ({ status }) }),
    } as unknown as ArgumentsHost;
    new DomainExceptionFilter().catch(error, host);
    return { status, json };
  }

  it.each([
    [new NotFoundError(), 404],
    [new ForbiddenError(), 403],
    [new IdempotencyConflictError(), 409],
    [new InvalidTransitionError(), 409],
    [new BusinessRuleError('SERVICE_INACTIVE', 'not available'), 422],
    [new InsufficientFundsError(), 422],
  ])('maps %s to HTTP %i with its domain code', (error, statusCode) => {
    const result = invoke(error);
    expect(result.status).toHaveBeenCalledWith(statusCode);
    expect(result.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: error.code, message: error.message }),
    );
  });

  it('does not expose unknown domain error details as an HTTP 500', () => {
    const result = invoke(new DomainError('INTERNAL_DETAIL', 'secret detail'));
    expect(result.status).toHaveBeenCalledWith(500);
    expect(result.json).toHaveBeenCalledWith({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    });
  });
});
