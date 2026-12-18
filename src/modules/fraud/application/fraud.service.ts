import { Inject, Injectable } from '@nestjs/common';
import {
  BUSINESS_RULES,
  type BusinessRules,
} from '../../../shared/config/business-rules';
import type { Money } from '../../../shared/money';
import {
  FEE_PORT,
  PAYMENT_QUERY_PORT,
  type FeePort,
  type FraudPort,
  type PaymentQueryPort,
} from '../../../shared/ports';
import { evaluateFraud, type FraudConfig } from '../domain/fraud-rules';
import {
  ACCOUNT_STATUS_PORT,
  type AccountStatusPort,
} from './account-status.port';

@Injectable()
export class FraudService implements FraudPort {
  constructor(
    @Inject(PAYMENT_QUERY_PORT)
    private readonly paymentQueryPort: PaymentQueryPort,
    @Inject(FEE_PORT)
    private readonly feePort: FeePort,
    @Inject(ACCOUNT_STATUS_PORT)
    private readonly accountStatusPort: AccountStatusPort,
    @Inject(BUSINESS_RULES)
    private readonly businessRules: BusinessRules,
  ) {}

  async check(input: {
    userId: string;
    billAmount: Money;
    fee: Money;
    at: Date;
  }): Promise<
    { passed: true } | { passed: false; rule: string; reason: string }
  > {
    const accountStatus = await this.accountStatusPort.getAccountStatus(
      input.userId,
    );
    const limits = await this.feePort.getLimits(
      accountStatus.verificationLevel,
    );

    const windowStart = new Date(
      input.at.getTime() - this.businessRules.velocityWindowSeconds * 1000,
    );
    const utcDayStart = new Date(
      Date.UTC(
        input.at.getUTCFullYear(),
        input.at.getUTCMonth(),
        input.at.getUTCDate(),
      ),
    );

    const [attemptsInWindow, spentToday] = await Promise.all([
      this.paymentQueryPort.countAttemptsSince(input.userId, windowStart),
      this.paymentQueryPort.sumSpentToday(input.userId, utcDayStart),
    ]);

    const config: FraudConfig = {
      velocityWindowSeconds: this.businessRules.velocityWindowSeconds,
      velocityMaxAttempts: this.businessRules.velocityMaxAttempts,
      velocityBlockMinutes: this.businessRules.velocityBlockMinutes,
    };

    const result = evaluateFraud(
      {
        userId: input.userId,
        billAmount: input.billAmount,
        fee: input.fee,
        at: input.at,
        attemptsInWindow,
        spentToday,
        verificationLevel: accountStatus.verificationLevel,
        blockedUntil: accountStatus.blockedUntil,
        blockedBySupport: accountStatus.blockedBySupport,
        limits,
      },
      config,
    );

    if (result.passed) {
      return { passed: true };
    }

    if (result.blockUntil) {
      await this.accountStatusPort.blockAccount({
        userId: input.userId,
        until: result.blockUntil,
        reason: result.reason,
        actorId: 'system',
      });
    }

    return {
      passed: false,
      rule: result.rule,
      reason: result.reason,
    };
  }
}
