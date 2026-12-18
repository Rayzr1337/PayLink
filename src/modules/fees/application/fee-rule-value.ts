import type { Money } from '../../../shared/money';

export type FeeRuleValueSource =
  | { readonly type: 'FIXED'; readonly amount: Money }
  | { readonly type: 'PERCENTAGE'; readonly percentage: string }
  | { readonly type: 'TIERED' }
  | { readonly type: 'PROMOTION' };

export function formatFeeRuleValue(rule: FeeRuleValueSource): string {
  switch (rule.type) {
    case 'FIXED':
      return rule.amount.toString();
    case 'PERCENTAGE':
      return rule.percentage;
    case 'TIERED':
    case 'PROMOTION':
      return '0.00';
  }
}
