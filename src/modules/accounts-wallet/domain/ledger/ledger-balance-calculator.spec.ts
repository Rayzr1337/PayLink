import { calculateWalletBalances } from './ledger-balance-calculator';

describe('calculateWalletBalances', () => {
  it('should increase available balance for TOP_UP', () => {
    expect(
      calculateWalletBalances([
        { type: 'TOP_UP', amount: '1000.00' },
      ]),
    ).toEqual({
      availableBalance: '1000.00',
      heldBalance: '0.00',
    });
  });

  it('should move available funds into held funds for HOLD', () => {
    expect(
      calculateWalletBalances([
        { type: 'TOP_UP', amount: '1000.00' },
        { type: 'HOLD', amount: '300.00' },
      ]),
    ).toEqual({
      availableBalance: '700.00',
      heldBalance: '300.00',
    });
  });

  it('should deduct held funds for CHARGE', () => {
    expect(
      calculateWalletBalances([
        { type: 'TOP_UP', amount: '1000.00' },
        { type: 'HOLD', amount: '300.00' },
        { type: 'CHARGE', amount: '300.00' },
      ]),
    ).toEqual({
      availableBalance: '700.00',
      heldBalance: '0.00',
    });
  });

  it('should return held funds to available balance for HOLD_RELEASE', () => {
    expect(
      calculateWalletBalances([
        { type: 'TOP_UP', amount: '1000.00' },
        { type: 'HOLD', amount: '300.00' },
        { type: 'HOLD_RELEASE', amount: '300.00' },
      ]),
    ).toEqual({
      availableBalance: '1000.00',
      heldBalance: '0.00',
    });
  });

  it.each(['FEE_INCOME', 'COMMISSION', 'REFUND'] as const)(
    'should increase available balance for %s',
    (type) => {
      expect(
        calculateWalletBalances([
          { type, amount: '50.00' },
        ]),
      ).toEqual({
        availableBalance: '50.00',
        heldBalance: '0.00',
      });
    },
  );

  it('should reject zero amounts', () => {
    expect(() =>
      calculateWalletBalances([
        { type: 'TOP_UP', amount: '0.00' },
      ]),
    ).toThrow('Ledger amounts must be greater than zero.');
  });

  it('should reject negative amounts', () => {
    expect(() =>
      calculateWalletBalances([
        { type: 'TOP_UP', amount: '-10.00' },
      ]),
    ).toThrow();
  });

  it('should reject amounts with more than two decimal places', () => {
    expect(() =>
      calculateWalletBalances([
        { type: 'TOP_UP', amount: '10.555' },
      ]),
    ).toThrow();
  });

  it('should reject a negative available balance', () => {
    expect(() =>
      calculateWalletBalances([
        { type: 'TOP_UP', amount: '100.00' },
        { type: 'HOLD', amount: '150.00' },
      ]),
    ).toThrow('Ledger produces a negative available balance.');
  });

  it('should reject a negative held balance', () => {
    expect(() =>
      calculateWalletBalances([
        { type: 'TOP_UP', amount: '100.00' },
        { type: 'HOLD_RELEASE', amount: '50.00' },
      ]),
    ).toThrow('Ledger produces a negative held balance.');
  });
});