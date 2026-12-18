import { DomainError } from '../../../../shared/errors';

export class InvalidInputError extends DomainError {
  constructor(message = 'Invalid input') {
    super('INVALID_INPUT', message);
  }
}
