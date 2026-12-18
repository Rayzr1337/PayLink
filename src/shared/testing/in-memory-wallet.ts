import {
  IdempotencyConflictError,
  InsufficientFundsError,
  InvalidTransitionError,
  NotFoundError,
} from '../errors';
import { Money } from '../money';
import type {
  LedgerEntryView,
  LedgerQueryPort,
  WalletPort,
} from '../ports';

export type WalletEntryType =
  | 'TOP_UP'
  | 'HOLD'
  | 'RELEASE_HOLD'
  | 'CHARGE'
  | 'FEE_INCOME'
  | 'COMMISSION'
  | 'REFUND';

export interface WalletEntry {
  readonly type: WalletEntryType;
  readonly userId: string;
  readonly paymentId?: string;
  readonly amount: Money;
  readonly source?: 'CARD' | 'AGENT_CASH';
  readonly actorId?: string;
  readonly approvedBy?: string;
  readonly reason?: string;
}

interface StoredWalletEntry extends WalletEntry {
  readonly id: string;
  readonly walletId: string;
  readonly idempotencyKey?: string;
  readonly createdAt: Date;
}

type NewWalletEntry = Omit<
  StoredWalletEntry,
  'id' | 'walletId' | 'createdAt'
>;

export class InMemoryWallet implements WalletPort, LedgerQueryPort {
  private static readonly FEE_INCOME_USER_ID = 'platform:fee-income';
  private readonly entryList: StoredWalletEntry[] = [];
  private readonly topUpsByIdempotencyKey = new Map<
    string,
    StoredWalletEntry
  >();
  private entryCounter = 0;

  snapshot(): () => void {
    const entries = this.entryList.map((entry) => ({
      ...entry,
      createdAt: new Date(entry.createdAt),
    }));
    const topUps = new Map(this.topUpsByIdempotencyKey);
    const entryCounter = this.entryCounter;
    return () => {
      this.entryList.splice(0, this.entryList.length, ...entries);
      this.topUpsByIdempotencyKey.clear();
      for (const [key, entry] of topUps) {
        this.topUpsByIdempotencyKey.set(key, entry);
      }
      this.entryCounter = entryCounter;
    };
  }

  get entries(): WalletEntry[] {
    return this.entryList.map((entry) => this.toWalletEntry(entry));
  }

  async getBalances(
    userId: string,
  ): Promise<{ available: Money; held: Money }> {
    return this.calculateBalances(userId);
  }

  async hold(input: {
    userId: string;
    paymentId: string;
    amount: Money;
  }): Promise<void> {
    if (this.findPaymentEntry(input.paymentId, 'HOLD')) {
      return;
    }

    const { available } = this.calculateBalances(input.userId);
    if (available.isLessThan(input.amount)) {
      throw new InsufficientFundsError(
        `User ${input.userId} has insufficient available balance`,
      );
    }

    this.record({
      type: 'HOLD',
      userId: input.userId,
      paymentId: input.paymentId,
      amount: input.amount,
    });
  }

  async releaseHold(paymentId: string): Promise<void> {
    if (this.findPaymentEntry(paymentId, 'RELEASE_HOLD')) {
      return;
    }

    const hold = this.findPaymentEntry(paymentId, 'HOLD');
    if (!hold) {
      throw new NotFoundError(`No hold found for payment ${paymentId}`);
    }
    if (this.findPaymentEntry(paymentId, 'CHARGE')) {
      throw new InvalidTransitionError(
        `Payment ${paymentId} has already been charged`,
      );
    }

    this.record({
      type: 'RELEASE_HOLD',
      userId: hold.userId,
      paymentId,
      amount: hold.amount,
    });
  }

  async charge(paymentId: string): Promise<void> {
    if (this.findPaymentEntry(paymentId, 'CHARGE')) {
      return;
    }

    const hold = this.findPaymentEntry(paymentId, 'HOLD');
    if (!hold) {
      throw new NotFoundError(`No hold found for payment ${paymentId}`);
    }
    if (this.findPaymentEntry(paymentId, 'RELEASE_HOLD')) {
      throw new InvalidTransitionError(
        `Payment ${paymentId} hold has been released`,
      );
    }

    this.record({
      type: 'CHARGE',
      userId: hold.userId,
      paymentId,
      amount: hold.amount,
    });
  }

  async creditFeeIncome(paymentId: string, amount: Money): Promise<void> {
    this.record({
      type: 'FEE_INCOME',
      userId: InMemoryWallet.FEE_INCOME_USER_ID,
      paymentId,
      amount,
    });
  }

  async creditCommission(input: {
    agentUserId: string;
    paymentId: string;
    amount: Money;
  }): Promise<void> {
    this.record({
      type: 'COMMISSION',
      userId: input.agentUserId,
      paymentId: input.paymentId,
      amount: input.amount,
    });
  }

  async refund(input: {
    paymentId: string;
    amount: Money;
    approvedBy: string;
    reason: string;
  }): Promise<void> {
    const paymentEntry = this.findPaymentEntry(
      input.paymentId,
      'CHARGE',
    ) ?? this.findPaymentEntry(input.paymentId, 'HOLD');
    if (!paymentEntry) {
      throw new NotFoundError(
        `No payment entries found for payment ${input.paymentId}`,
      );
    }

    this.record({
      type: 'REFUND',
      userId: paymentEntry.userId,
      paymentId: input.paymentId,
      amount: input.amount,
      approvedBy: input.approvedBy,
      reason: input.reason,
    });
  }

  async topUp(input: {
    userId: string;
    amount: Money;
    source: 'CARD' | 'AGENT_CASH';
    actorId: string;
    idempotencyKey: string;
  }): Promise<void> {
    const key = this.topUpIdempotencyKey(input.userId, input.idempotencyKey);
    const existing = this.topUpsByIdempotencyKey.get(key);
    if (existing) {
      if (!existing.amount.equals(input.amount)) {
        throw new IdempotencyConflictError();
      }
      return;
    }

    const entry = this.record({
      type: 'TOP_UP',
      userId: input.userId,
      amount: input.amount,
      source: input.source,
      actorId: input.actorId,
      idempotencyKey: input.idempotencyKey,
    });
    this.topUpsByIdempotencyKey.set(key, entry);
  }

  async listEntriesByPayment(
    paymentId: string,
  ): Promise<LedgerEntryView[]> {
    return this.entryList
      .filter((entry) => entry.paymentId === paymentId)
      .map((entry) => this.toLedgerEntryView(entry));
  }

  private calculateBalances(userId: string): {
    available: Money;
    held: Money;
  } {
    let available = Money.zero();
    let held = Money.zero();

    for (const entry of this.entryList) {
      if (entry.userId !== userId) {
        continue;
      }

      switch (entry.type) {
        case 'TOP_UP':
        case 'COMMISSION':
        case 'REFUND':
        case 'FEE_INCOME':
          available = available.add(entry.amount);
          break;
        case 'HOLD':
          available = available.subtract(entry.amount);
          held = held.add(entry.amount);
          break;
        case 'RELEASE_HOLD':
          available = available.add(entry.amount);
          held = held.subtract(entry.amount);
          break;
        case 'CHARGE':
          held = held.subtract(entry.amount);
          break;
      }
    }

    return { available, held };
  }

  private record(entry: NewWalletEntry): StoredWalletEntry {
    this.entryCounter += 1;
    const stored: StoredWalletEntry = {
      ...entry,
      id: `ledger-${this.entryCounter}`,
      walletId: entry.userId,
      createdAt: new Date(),
    };
    this.entryList.push(stored);
    return stored;
  }

  private toWalletEntry(entry: StoredWalletEntry): WalletEntry {
    return {
      type: entry.type,
      userId: entry.userId,
      amount: entry.amount,
      ...(entry.paymentId !== undefined
        ? { paymentId: entry.paymentId }
        : {}),
      ...(entry.source !== undefined ? { source: entry.source } : {}),
      ...(entry.actorId !== undefined ? { actorId: entry.actorId } : {}),
      ...(entry.approvedBy !== undefined
        ? { approvedBy: entry.approvedBy }
        : {}),
      ...(entry.reason !== undefined ? { reason: entry.reason } : {}),
    };
  }

  private topUpIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): string {
    return `${userId}\u0000${idempotencyKey}`;
  }

  private toLedgerEntryView(entry: StoredWalletEntry): LedgerEntryView {
    return {
      id: entry.id,
      walletId: entry.walletId,
      type: entry.type,
      availableDelta: this.availableDelta(entry).toString(),
      heldDelta: this.heldDelta(entry).toString(),
      ...(entry.paymentId !== undefined
        ? { paymentId: entry.paymentId }
        : {}),
      createdAt: entry.createdAt.toISOString(),
    };
  }

  private availableDelta(entry: StoredWalletEntry): Money {
    switch (entry.type) {
      case 'HOLD':
        return Money.zero().subtract(entry.amount);
      case 'TOP_UP':
      case 'RELEASE_HOLD':
      case 'FEE_INCOME':
      case 'COMMISSION':
      case 'REFUND':
        return entry.amount;
      case 'CHARGE':
        return Money.zero();
    }
  }

  private heldDelta(entry: StoredWalletEntry): Money {
    switch (entry.type) {
      case 'HOLD':
        return entry.amount;
      case 'RELEASE_HOLD':
      case 'CHARGE':
        return Money.zero().subtract(entry.amount);
      case 'TOP_UP':
      case 'FEE_INCOME':
      case 'COMMISSION':
      case 'REFUND':
        return Money.zero();
    }
  }

  private findPaymentEntry(
    paymentId: string,
    type: WalletEntryType,
  ): StoredWalletEntry | undefined {
    return this.entryList.find(
      (entry) => entry.type === type && entry.paymentId === paymentId,
    );
  }
}
