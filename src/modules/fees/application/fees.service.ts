import { Inject, Injectable } from '@nestjs/common';
import {
  BUSINESS_RULES,
  type BusinessRules,
} from '../../../shared/config/business-rules';
import type { Money } from '../../../shared/money';
import type { FeePort } from '../../../shared/ports';
import {
  FEE_RULE_REPOSITORY,
  type FeeRuleRepository,
} from './fee-rule.repository';

@Injectable()
export class FeesService implements FeePort {
  constructor(
    @Inject(FEE_RULE_REPOSITORY)
    private readonly feeRuleRepository: FeeRuleRepository,
    @Inject(BUSINESS_RULES)
    private readonly businessRules: BusinessRules,
  ) {}

  async calculateFee(_input: {
    billerCode: string;
    amount: Money;
    at: Date;
  }): Promise<Money> {
    throw new Error('Not implemented');
  }

  async calculateCommission(_fee: Money): Promise<Money> {
    throw new Error('Not implemented');
  }

  async getLimits(_verificationLevel: 'BASIC' | 'VERIFIED'): Promise<{
    daily: Money;
    minSingle: Money;
    maxSingle: Money;
  }> {
    throw new Error('Not implemented');
  }
}
