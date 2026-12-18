import { Money } from '../../../../shared/money';
import { InsufficientFundsError } from '../errors/insufficient-funds.error';
import {
  assertNonNegativeAmount,
  assertPositiveAmount,
  assertSufficientAvailable,
} from './wallet-rules';

describe('wallet rules', () => {
  it('accepts positive amounts', () => {
    expect(() => assertPositiveAmount(Money.of('10.00'))).not.toThrow();
  });

  it.each(['0.00', '-0.01', '-5.00'])(
    'rejects non-positive amount %s',
    (amount) => {
      expect(() => assertPositiveAmount(Money.of(amount))).toThrowError(
        expect.objectContaining({ code: 'INVALID_AMOUNT' }),
      );
    },
  );

  it('accepts zero for fee and commission entries', () => {
    expect(() => assertNonNegativeAmount(Money.of('0.00'))).not.toThrow();
  });

  it('rejects negative amounts for non-negative checks', () => {
    expect(() => assertNonNegativeAmount(Money.of('-0.01'))).toThrowError(
      expect.objectContaining({ code: 'INVALID_AMOUNT' }),
    );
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
});
