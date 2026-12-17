import { Money } from '../money';
import type { PaymentQueryPort } from '../ports';

export interface FakeAttempt {
  userId: string;
  at: Date;
}

export interface FakeSpend {
  userId: string;
  at: Date;
  amount: Money;
}

export interface FakePaymentQuerySeed {
  attempts?: FakeAttempt[];
  spends?: FakeSpend[];
}

export class FakePaymentQuery implements PaymentQueryPort {
  private readonly attempts: FakeAttempt[] = [];
  private readonly spends: FakeSpend[] = [];

  constructor(seed: FakePaymentQuerySeed = {}) {
    for (const attempt of seed.attempts ?? []) {
      this.recordAttempt(attempt.userId, attempt.at);
    }
    for (const spend of seed.spends ?? []) {
      this.recordSpend(spend);
    }
  }

  recordAttempt(userId: string, at: Date): void {
    this.attempts.push({ userId, at: new Date(at.getTime()) });
  }

  recordSpend(spend: FakeSpend): void {
    this.spends.push({
      userId: spend.userId,
      at: new Date(spend.at.getTime()),
      amount: spend.amount,
    });
  }

  async countAttemptsSince(userId: string, since: Date): Promise<number> {
    const threshold = since.getTime();
    return this.attempts.filter(
      (attempt) =>
        attempt.userId === userId && attempt.at.getTime() >= threshold,
    ).length;
  }

  async sumSpentToday(userId: string, utcDayStart: Date): Promise<Money> {
    const threshold = utcDayStart.getTime();
    return this.spends
      .filter(
        (spend) =>
          spend.userId === userId && spend.at.getTime() >= threshold,
      )
      .reduce(
        (total, spend) => total.add(spend.amount),
        Money.zero(),
      );
  }
}
