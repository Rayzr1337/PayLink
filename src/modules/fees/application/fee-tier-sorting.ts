import { BusinessRuleError } from '../../../shared/errors';
import type { FeeTierData } from './fee-rule.repository';

export function sortAndValidateFeeTiers<T extends FeeTierData>(
  tiers: readonly T[],
): T[] {
  const sorted = [...tiers].sort((a, b) => {
    if (a.upToAmount === null && b.upToAmount === null) {
      return 0;
    }
    if (a.upToAmount === null) {
      return 1;
    }
    if (b.upToAmount === null) {
      return -1;
    }
    if (a.upToAmount.isLessThan(b.upToAmount)) {
      return -1;
    }
    if (a.upToAmount.isGreaterThan(b.upToAmount)) {
      return 1;
    }
    return 0;
  });

  if (sorted.length === 0 || sorted[sorted.length - 1].upToAmount !== null) {
    throw new BusinessRuleError(
      'INVALID_TIERED_FEE_RULE',
      'Tiered fee rule must end with an open-ended tier (upToAmount: null)',
    );
  }

  return sorted;
}
