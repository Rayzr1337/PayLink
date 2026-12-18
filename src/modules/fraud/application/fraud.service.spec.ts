import { DEFAULT_BUSINESS_RULES } from '../../../shared/config/business-rules';
import { Money } from '../../../shared/money';
import { FakeFee } from '../../../shared/testing/fake-fee';
import { FakePaymentQuery } from '../../../shared/testing/fake-payment-query';
import type {
  AccountStatus,
  AccountStatusPort,
} from './account-status.port';
import { FraudService } from './fraud.service';

class InMemoryAccountStatus implements AccountStatusPort {
  private readonly accounts = new Map<string, AccountStatus>();
  readonly blockCalls: Array<{
    userId: string;
    until: Date | null;
    reason: string;
    actorId: string;
  }> = [];

  constructor(initial: Record<string, AccountStatus> = {}) {
    for (const [userId, status] of Object.entries(initial)) {
      this.accounts.set(userId, { ...status });
    }
  }

  async getAccountStatus(userId: string): Promise<AccountStatus> {
    return (
      this.accounts.get(userId) ?? {
        verificationLevel: 'BASIC',
        blockedUntil: null,
        blockedBySupport: false,
      }
    );
  }

  async blockAccount(input: {
    userId: string;
    until: Date | null;
    reason: string;
    actorId: string;
  }): Promise<void> {
    this.blockCalls.push({ ...input });
    const current = await this.getAccountStatus(input.userId);
    this.accounts.set(input.userId, {
      ...current,
      blockedUntil: input.until ? new Date(input.until.getTime()) : null,
      blockedBySupport: input.until === null ? true : current.blockedBySupport,
    });
  }

  async unblockAccount(input: {
    userId: string;
    reason: string;
    actorId: string;
  }): Promise<void> {
    const current = await this.getAccountStatus(input.userId);
    this.accounts.set(input.userId, {
      ...current,
      blockedUntil: null,
      blockedBySupport: false,
    });
  }
}

describe('FraudService (FraudPort)', () => {
  const userId = 'user-1';

  it('builds context from PaymentQueryPort, FeePort.getLimits, and AccountStatusPort and returns passed: true when all checks pass', async () => {
    const at = new Date('2026-12-18T12:00:00.000Z');
    const paymentQuery = new FakePaymentQuery({
      attempts: [
        { userId, at: new Date('2026-12-18T11:59:30.000Z') },
        { userId, at },
      ],
      spends: [
        // Yesterday UTC should be ignored
        {
          userId,
          at: new Date('2026-12-17T23:59:59.000Z'),
          amount: Money.of('4500.00'),
        },
        // Today UTC counts
        {
          userId,
          at: new Date('2026-12-18T00:00:00.000Z'),
          amount: Money.of('4000.00'),
        },
      ],
    });
    const feePort = new FakeFee();
    const accountStatus = new InMemoryAccountStatus({
      [userId]: {
        verificationLevel: 'BASIC',
        blockedUntil: null,
        blockedBySupport: false,
      },
    });
    const service = new FraudService(
      paymentQuery,
      feePort,
      accountStatus,
      DEFAULT_BUSINESS_RULES,
    );

    const result = await service.check({
      userId,
      billAmount: Money.of('997.50'),
      fee: Money.of('2.50'),
      at,
    });

    expect(result).toEqual({ passed: true });
    expect(feePort.limitsCalls).toEqual(['BASIC']);
    expect(accountStatus.blockCalls).toHaveLength(0);
  });

  it('calls blockAccount with until = at + 10 minutes when velocity trips (> 5 attempts in 60s), then rejects at +9m59s and allows at +10m00s', async () => {
    const t0 = new Date('2026-12-18T12:00:00.000Z');
    const paymentQuery = new FakePaymentQuery({
      attempts: [
        { userId, at: new Date('2026-12-18T11:59:10.000Z') },
        { userId, at: new Date('2026-12-18T11:59:20.000Z') },
        { userId, at: new Date('2026-12-18T11:59:30.000Z') },
        { userId, at: new Date('2026-12-18T11:59:40.000Z') },
        { userId, at: new Date('2026-12-18T11:59:50.000Z') },
        { userId, at: t0 },
      ],
    });
    const feePort = new FakeFee();
    const accountStatus = new InMemoryAccountStatus();
    const service = new FraudService(
      paymentQuery,
      feePort,
      accountStatus,
      DEFAULT_BUSINESS_RULES,
    );

    const tripped = await service.check({
      userId,
      billAmount: Money.of('50.00'),
      fee: Money.of('2.50'),
      at: t0,
    });

    expect(tripped.passed).toBe(false);
    if (!tripped.passed) {
      expect(tripped.rule).toBe('VelocityRule');
    }
    expect(accountStatus.blockCalls).toHaveLength(1);
    expect(accountStatus.blockCalls[0].userId).toBe(userId);
    expect(accountStatus.blockCalls[0].until).toEqual(
      new Date('2026-12-18T12:10:00.000Z'),
    );

    const at9m59s = new Date('2026-12-18T12:09:59.000Z');
    const blocked = await service.check({
      userId,
      billAmount: Money.of('50.00'),
      fee: Money.of('2.50'),
      at: at9m59s,
    });
    expect(blocked.passed).toBe(false);
    if (!blocked.passed) {
      expect(blocked.rule).toBe('BlockedAccountRule');
    }

    const at10m00s = new Date('2026-12-18T12:10:00.000Z');
    const unblocked = await service.check({
      userId,
      billAmount: Money.of('50.00'),
      fee: Money.of('2.50'),
      at: at10m00s,
    });
    expect(unblocked).toEqual({ passed: true });
  });

  it('does not call blockAccount when DailyLimitRule rejects', async () => {
    const at = new Date('2026-12-18T12:00:00.000Z');
    const paymentQuery = new FakePaymentQuery({
      attempts: [{ userId, at }],
      spends: [{ userId, at, amount: Money.of('4000.00') }],
    });
    const feePort = new FakeFee();
    const accountStatus = new InMemoryAccountStatus();
    const service = new FraudService(
      paymentQuery,
      feePort,
      accountStatus,
      DEFAULT_BUSINESS_RULES,
    );

    const result = await service.check({
      userId,
      billAmount: Money.of('997.51'),
      fee: Money.of('2.50'),
      at,
    });

    expect(result.passed).toBe(false);
    if (!result.passed) {
      expect(result.rule).toBe('DailyLimitRule');
    }
    expect(accountStatus.blockCalls).toHaveLength(0);
  });
});
