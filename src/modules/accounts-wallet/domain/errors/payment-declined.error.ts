import { DomainError } from '../../../../shared/errors';

export class PaymentDeclinedError extends DomainError {
  constructor(message = 'Simulated card transaction was declined') {
    super('PAYMENT_DECLINED', message);
  }
}
