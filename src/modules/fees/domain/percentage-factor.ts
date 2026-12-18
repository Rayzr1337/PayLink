import Decimal from 'decimal.js';

export function toPercentageFactor(percentage: string | number): string {
  return new Decimal(String(percentage)).div(100).toFixed();
}
