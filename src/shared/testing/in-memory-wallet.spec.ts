import {
  IdempotencyConflictError,
  InsufficientFundsError,
} from '../errors';
import { Money } from '../money';
import type { LedgerQueryPort } from '../ports';
import { InMemoryWallet } from './in-memory-wallet';

describe('InMemoryWallet', () => {
  async function fundedWallet(amount = '100.00'): Promise<InMemoryWallet> {
    const wallet = new InMemoryWallet();
    await wallet.topUp({
      userId: 'user-1',
      amount: Money.of(amount),
      source: 'CARD',
      actorId: 'user-1',
      idempotencyKey: 'topup-1',
    });
    return wallet;
  }

  it('holds funds by moving available balance to held', async () => {
    const wallet = await fundedWallet();

    await wallet.hold({
      userId: 'user-1',
      paymentId: 'payment-1',
      amount: Money.of('30.00'),
    });

    const balances = await wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('70.00');
    expect(balances.held.toString()).toBe('30.00');
  });

  it('releases a hold back to available balance', async () => {
    const wallet = await fundedWallet();
    await wallet.hold({
      userId: 'user-1',
      paymentId: 'payment-1',
      amount: Money.of('30.00'),
    });

    await wallet.releaseHold('payment-1');

    const balances = await wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('100.00');
    expect(balances.held.toString()).toBe('0.00');
  });

  it('charges held funds without changing available balance again', async () => {
    const wallet = await fundedWallet();
    await wallet.hold({
      userId: 'user-1',
      paymentId: 'payment-1',
      amount: Money.of('30.00'),
    });

    await wallet.charge('payment-1');

    const balances = await wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('70.00');
    expect(balances.held.toString()).toBe('0.00');
    expect(wallet.entries.some((entry) => entry.type === 'CHARGE')).toBe(true);
  });

  it('throws InsufficientFundsError when available balance is too low', async () => {
    const wallet = await fundedWallet('20.00');

    await expect(
      wallet.hold({
        userId: 'user-1',
        paymentId: 'payment-1',
        amount: Money.of('30.00'),
      }),
    ).rejects.toBeInstanceOf(InsufficientFundsError);

    const balances = await wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('20.00');
    expect(balances.held.toString()).toBe('0.00');
    expect(wallet.entries).toHaveLength(1);
  });

  it('makes hold, releaseHold and charge idempotent per paymentId', async () => {
    const wallet = await fundedWallet();

    await wallet.hold({
      userId: 'user-1',
      paymentId: 'payment-1',
      amount: Money.of('30.00'),
    });
    await wallet.hold({
      userId: 'user-1',
      paymentId: 'payment-1',
      amount: Money.of('30.00'),
    });
    await wallet.releaseHold('payment-1');
    await wallet.releaseHold('payment-1');

    await wallet.hold({
      userId: 'user-1',
      paymentId: 'payment-2',
      amount: Money.of('40.00'),
    });
    await wallet.charge('payment-2');
    await wallet.charge('payment-2');

    const balances = await wallet.getBalances('user-1');
    expect(balances.available.toString()).toBe('60.00');
    expect(balances.held.toString()).toBe('0.00');
    expect(
      wallet.entries.filter((entry) => entry.paymentId === 'payment-1'),
    ).toHaveLength(2);
    expect(
      wallet.entries.filter((entry) => entry.paymentId === 'payment-2'),
    ).toHaveLength(2);
  });

  it('derives balances equal to the sum of entries', async () => {
    const wallet = await fundedWallet('200.00');

    await wallet.hold({
      userId: 'user-1',
      paymentId: 'payment-1',
      amount: Money.of('50.00'),
    });
    await wallet.hold({
      userId: 'user-1',
      paymentId: 'payment-2',
      amount: Money.of('25.00'),
    });
    await wallet.releaseHold('payment-2');
    await wallet.charge('payment-1');
    await wallet.creditFeeIncome('payment-1', Money.of('2.50'));
    await wallet.creditCommission({
      agentUserId: 'agent-1',
      paymentId: 'payment-3',
      amount: Money.of('1.00'),
    });
    await wallet.refund({
      paymentId: 'payment-1',
      amount: Money.of('10.00'),
      approvedBy: 'admin-1',
      reason: 'support refund',
    });

    const entries = wallet.entries;
    const userEntries = entries.filter((entry) => entry.userId === 'user-1');

    const availableFromEntries = userEntries.reduce((total, entry) => {
      if (
        entry.type === 'TOP_UP' ||
        entry.type === 'HOLD_RELEASE' ||
        entry.type === 'REFUND'
      ) {
        return total.add(entry.amount);
      }
      if (entry.type === 'HOLD') {
        return total.subtract(entry.amount);
      }
      return total;
    }, Money.zero());

    const heldFromEntries = userEntries.reduce((total, entry) => {
      if (entry.type === 'HOLD') {
        return total.add(entry.amount);
      }
      if (
        entry.type === 'HOLD_RELEASE' ||
        entry.type === 'CHARGE'
      ) {
        return total.subtract(entry.amount);
      }
      return total;
    }, Money.zero());

    const balances = await wallet.getBalances('user-1');
    expect(balances.available.equals(availableFromEntries)).toBe(true);
    expect(balances.held.equals(heldFromEntries)).toBe(true);
    expect(balances.available.toString()).toBe('160.00');
    expect(balances.held.toString()).toBe('0.00');
    expect(userEntries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
      'HOLD',
      'HOLD',
      'HOLD_RELEASE',
      'CHARGE',
      'REFUND',
    ]);
    expect(entries.map((entry) => entry.type)).toEqual([
      'TOP_UP',
      'HOLD',
      'HOLD',
      'HOLD_RELEASE',
      'CHARGE',
      'FEE_INCOME',
      'COMMISSION',
      'REFUND',
    ]);
    expect(
      (await wallet.getBalances('agent-1')).available.toString(),
    ).toBe('1.00');
    expect(
      (await wallet.getBalances('user-1')).available.toString(),
    ).toBe('160.00');
  });

  it('returns without a new entry for the same top-up key and amount', async () => {
    const wallet = new InMemoryWallet();

    await wallet.topUp({
      userId: 'user-1',
      amount: Money.of('100.00'),
      source: 'CARD',
      actorId: 'user-1',
      idempotencyKey: 'topup-key-1',
    });
    await wallet.topUp({
      userId: 'user-1',
      amount: Money.of('100.00'),
      source: 'CARD',
      actorId: 'user-1',
      idempotencyKey: 'topup-key-1',
    });

    expect(wallet.entries).toHaveLength(1);
    expect(
      (await wallet.getBalances('user-1')).available.toString(),
    ).toBe('100.00');
  });

  it('throws IdempotencyConflictError when a top-up key is reused with a different amount', async () => {
    const wallet = new InMemoryWallet();

    await wallet.topUp({
      userId: 'user-1',
      amount: Money.of('100.00'),
      source: 'CARD',
      actorId: 'user-1',
      idempotencyKey: 'topup-key-1',
    });

    await expect(
      wallet.topUp({
        userId: 'user-1',
        amount: Money.of('150.00'),
        source: 'CARD',
        actorId: 'user-1',
        idempotencyKey: 'topup-key-1',
      }),
    ).rejects.toBeInstanceOf(IdempotencyConflictError);

    expect(wallet.entries).toHaveLength(1);
    expect(
      (await wallet.getBalances('user-1')).available.toString(),
    ).toBe('100.00');
  });

  it('scopes top-up idempotency keys per wallet', async () => {
    const wallet = new InMemoryWallet();

    await wallet.topUp({
      userId: 'user-1',
      amount: Money.of('100.00'),
      source: 'CARD',
      actorId: 'user-1',
      idempotencyKey: 'shared-key',
    });
    await wallet.topUp({
      userId: 'user-2',
      amount: Money.of('50.00'),
      source: 'CARD',
      actorId: 'user-2',
      idempotencyKey: 'shared-key',
    });

    expect(wallet.entries).toHaveLength(2);
    expect(
      (await wallet.getBalances('user-1')).available.toString(),
    ).toBe('100.00');
    expect(
      (await wallet.getBalances('user-2')).available.toString(),
    ).toBe('50.00');
  });

  it('lists payment ledger entries with string deltas and timestamps', async () => {
    const wallet = await fundedWallet('200.00');
    await wallet.hold({
      userId: 'user-1',
      paymentId: 'payment-1',
      amount: Money.of('50.00'),
    });
    await wallet.hold({
      userId: 'user-1',
      paymentId: 'payment-2',
      amount: Money.of('25.00'),
    });
    await wallet.creditFeeIncome('payment-1', Money.of('2.50'));
    await wallet.charge('payment-1');
    await wallet.refund({
      paymentId: 'payment-1',
      amount: Money.of('10.00'),
      approvedBy: 'admin-1',
      reason: 'support refund',
    });
    await wallet.releaseHold('payment-2');

    const ledger = wallet as unknown as LedgerQueryPort;
    const paymentOneEntries = await ledger.listEntriesByPayment('payment-1');

    expect(paymentOneEntries.map((entry) => entry.type)).toEqual([
      'HOLD',
      'FEE_INCOME',
      'CHARGE',
      'REFUND',
    ]);
    expect(paymentOneEntries.map((entry) => entry.availableDelta)).toEqual([
      '-50.00',
      '2.50',
      '0.00',
      '10.00',
    ]);
    expect(paymentOneEntries.map((entry) => entry.heldDelta)).toEqual([
      '50.00',
      '0.00',
      '-50.00',
      '0.00',
    ]);
    for (const entry of paymentOneEntries) {
      expect(entry.id).toEqual(expect.any(String));
      expect(entry.id.length).toBeGreaterThan(0);
      expect(entry.walletId).toEqual(expect.any(String));
      expect(entry.paymentId).toBe('payment-1');
      expect(entry.createdAt).toBe(new Date(entry.createdAt).toISOString());
    }

    const paymentTwoEntries = await ledger.listEntriesByPayment('payment-2');
    expect(paymentTwoEntries.map((entry) => entry.type)).toEqual([
      'HOLD',
      'HOLD_RELEASE',
    ]);
    expect(paymentTwoEntries.map((entry) => entry.availableDelta)).toEqual([
      '-25.00',
      '25.00',
    ]);
    expect(paymentTwoEntries.map((entry) => entry.heldDelta)).toEqual([
      '25.00',
      '-25.00',
    ]);
    expect(await ledger.listEntriesByPayment('missing')).toEqual([]);
  });
});
