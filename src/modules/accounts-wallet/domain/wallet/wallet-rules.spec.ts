import { Money } from '../../../../shared/money';
import { InsufficientFundsError } from '../errors/insufficient-funds.error';
import {
  assertNonNegativeAmount,
  assertPositiveAmount,
  assertSufficientAvailable,
  parseAmountInput,
} from './wallet-rules';

function captureError(fn: () => void): unknown {
  try {
    fn();
  } catch (error: unknown) {
    return error;
  }
  throw new Error('Expected function to throw');
}

describe('wallet rules', () => {
  it('accepts positive amounts', () => {
    expect(() => assertPositiveAmount(Money.of('10.00'))).not.toThrow();
  });

  it.each(['0.00', '-0.01', '-5.00'])(
    'rejects non-positive amount %s',
    (amount) => {
      const error = captureError(() =>
        assertPositiveAmount(Money.of(amount)),
      );
      expect(error).toMatchObject({ code: 'INVALID_AMOUNT' });
    },
  );

  it('accepts zero for fee and commission entries', () => {
    expect(() => assertNonNegativeAmount(Money.of('0.00'))).not.toThrow();
  });

  it('rejects negative amounts for non-negative checks', () => {
    const error = captureError(() =>
      assertNonNegativeAmount(Money.of('-0.01')),
    );
    expect(error).toMatchObject({ code: 'INVALID_AMOUNT' });
  });

  it('throws InsufficientFundsError when available balance is too low', () => {
    expect(() =>
      assertSufficientAvailable(Money.of('20.00'), Money.of('20.01')),
    ).toThrow(InsufficientFundsError);
  });

  it('allows a hold equal to the available balance', () => {
    expect(() =>
      assertSufficientAvailable(Money.of('20.00'), Money.of('20.00')),
    ).not.toThrow();
  });

  it('parses a trimmed positive amount with up to two decimals', () => {
    expect(parseAmountInput(' 10.50 ').toString()).toBe('10.50');
  });

  it.each([10.5, null, undefined, '', '-1.00', '0', '0.00', '1.234', 'abc'])(
    'rejects invalid amount input %s',
    (value) => {
      const error = captureError(() => parseAmountInput(value));
      expect(error).toMatchObject({ code: 'INVALID_AMOUNT' });
    },
  );
});
