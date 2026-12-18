import type { Money } from '../../../shared/money';
import { toPercentageFactor } from './percentage-factor';

export function calculateCommission(
  fee: Money,
  commissionPercentage: string | number,
): Money {
  return fee.multiply(toPercentageFactor(commissionPercentage));
}
