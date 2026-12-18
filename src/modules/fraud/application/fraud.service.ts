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

  async check(_input: {
    userId: string;
    billAmount: Money;
    fee: Money;
    at: Date;
  }): Promise<
    { passed: true } | { passed: false; rule: string; reason: string }
  > {
    throw new Error('not implemented');
  }
}
