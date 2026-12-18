import { DomainError } from '../../../../shared/errors';

export class DuplicatePhoneError extends DomainError {
  constructor(message = 'Phone number is already registered') {
    super('DUPLICATE_PHONE', message);
  }
}
