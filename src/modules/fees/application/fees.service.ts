import { Inject, Injectable } from '@nestjs/common';
import {
  BUSINESS_RULES,
  type BusinessRules,
} from '../../../shared/config/business-rules';
import { NotFoundError } from '../../../shared/errors';
import type { Money } from '../../../shared/money';
import type { FeePort } from '../../../shared/ports';
import { calculateCommission, calculateFee } from '../domain/fee-calculator';
import { codeToBillerName } from './biller-code';
import { buildFeeCalculationConfig } from './build-fee-calculation-config';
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

  async calculateFee(input: {
    billerCode: string;
    amount: Money;
    at: Date;
  }): Promise<Money> {
    const normalizedBillerCode = codeToBillerName(input.billerCode);
    const rules =
      await this.feeRuleRepository.findBillerRulesByBillerName(
        normalizedBillerCode,
      );
    const config = buildFeeCalculationConfig(
      normalizedBillerCode,
      rules,
      input.at,
    );

    return calculateFee(
      {
        billerCode: normalizedBillerCode,
        amount: input.amount,
        at: input.at,
      },
      config,
    );
  }

  async calculateCommission(fee: Money): Promise<Money> {
    return calculateCommission(fee, this.businessRules.commissionPercentage);
  }

  async getLimits(verificationLevel: 'BASIC' | 'VERIFIED'): Promise<{
    daily: Money;
    minSingle: Money;
    maxSingle: Money;
  }> {
    const limit =
      await this.feeRuleRepository.findLimitConfig(verificationLevel);
    if (!limit) {
      throw new NotFoundError(
        `LimitConfig for verification level ${verificationLevel} not found`,
      );
    }

    return {
      daily: limit.dailyLimit,
      minSingle: limit.minSinglePayment,
      maxSingle: limit.maxSinglePayment,
    };
  }
}
