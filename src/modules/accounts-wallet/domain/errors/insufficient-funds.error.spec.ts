import { InsufficientFundsError } from './insufficient-funds.error';

describe('InsufficientFundsError', () => {
  it('should create an error with the correct name and message', () => {
    const error = new InsufficientFundsError('500.00', '200.00');

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(InsufficientFundsError);
    expect(error.name).toBe('InsufficientFundsError');

    expect(error.message).toBe(
      'Insufficient funds. Requested: 500.00, available: 200.00.',
    );
  });

  it('should preserve requested and available amounts', () => {
    const error = new InsufficientFundsError('500.00', '200.00');

    expect(error.requestedAmount).toBe('500.00');
    expect(error.availableAmount).toBe('200.00');
  });
});