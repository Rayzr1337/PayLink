import { BusinessRuleError } from '../../../shared/errors';
import type { BillerFeeRuleConfig } from '../domain/fee-calculator';
import type { FeeRuleData } from './fee-rule.repository';
import { sortAndValidateFeeTiers } from './fee-tier-sorting';

export function toDomainRuleConfig(rule: FeeRuleData): BillerFeeRuleConfig {
  switch (rule.type) {
    case 'FIXED':
      return {
        type: 'FIXED',
        amount: rule.amount,
      };
    case 'PERCENTAGE':
      return {
        type: 'PERCENTAGE',
        percentage: rule.percentage,
        minFee: rule.minFee,
      };
    case 'TIERED':
      return {
        type: 'TIERED',
        tiers: sortAndValidateFeeTiers(rule.tiers).map((tier) => ({
          upToAmount: tier.upToAmount,
          fee: tier.fee,
        })),
      };
    case 'PROMOTION':
      throw new BusinessRuleError(
        'INVALID_FEE_RULE',
        'PROMOTION cannot be used as a normal biller fee rule',
      );
  }
}
