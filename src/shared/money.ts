import Decimal from 'decimal.js';

const ROUNDING = Decimal.ROUND_HALF_UP;
const MoneyDecimal = Decimal.clone({ rounding: ROUNDING });

export class Money {
  private constructor(private readonly value: Decimal) {}

  static of(value: string | number | { toString(): string }): Money {
    return Money.fromDecimal(Money.parse(value));
  }

  static zero(): Money {
    return Money.of('0');
  }

  add(other: Money): Money {
    return Money.fromDecimal(this.value.plus(other.value));
  }

  subtract(other: Money): Money {
    return Money.fromDecimal(this.value.minus(other.value));
  }

  multiply(factor: string | number): Money {
    const multiplier = Money.parse(factor);
    return Money.fromDecimal(this.value.times(multiplier));
  }

  isLessThan(other: Money): boolean {
    return this.value.lessThan(other.value);
  }

  isGreaterThan(other: Money): boolean {
    return this.value.greaterThan(other.value);
  }

  isLessThanOrEqual(other: Money): boolean {
    return this.value.lessThanOrEqualTo(other.value);
  }

  equals(other: Money): boolean {
    return this.value.equals(other.value);
  }

  isNegative(): boolean {
    return this.value.isNegative() && !this.value.isZero();
  }

  toString(): string {
    return this.value.isZero() ? '0.00' : this.value.toFixed(2);
  }

  private static fromDecimal(value: Decimal): Money {
    return new Money(value.toDecimalPlaces(2, ROUNDING));
  }

  private static parse(
    value: string | number | { toString(): string },
  ): Decimal {
    let text: string;

    if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        throw new Error('Invalid money amount');
      }
      text = value.toString();
    } else if (typeof value === 'string') {
      text = value.trim();
    } else if (
      value !== null &&
      typeof value === 'object' &&
      typeof value.toString === 'function'
    ) {
      text = value.toString().trim();
    } else {
      throw new Error('Invalid money amount');
    }

    if (text.length === 0) {
      throw new Error('Invalid money amount');
    }

    let parsed: Decimal;
    try {
      parsed = new MoneyDecimal(text);
    } catch {
      throw new Error(`Invalid money amount: ${text}`);
    }

    if (parsed.isNaN() || !parsed.isFinite()) {
      throw new Error(`Invalid money amount: ${text}`);
    }

    return parsed;
  }
}
