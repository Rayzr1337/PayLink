import { DomainError } from '../../../../shared/errors';

export class InvalidAmountError extends DomainError {
  constructor(message = 'Invalid amount') {
    super('INVALID_AMOUNT', message);
  }
}
