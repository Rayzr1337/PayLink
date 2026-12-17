import { Money } from './money';

describe('Money', () => {
  it('adds decimal amounts without floating point drift', () => {
    expect(Money.of('0.1').add(Money.of('0.2')).toString()).toBe('0.30');
    expect(Money.of(0.1).add(Money.of(0.2)).toString()).toBe('0.30');
  });

  it('rounds half up to two decimal places', () => {
    expect(Money.of('1.005').toString()).toBe('1.01');
    expect(Money.of('2.675').toString()).toBe('2.68');
    expect(Money.of({ toString: () => '12.345' }).toString()).toBe('12.35');
    expect(Money.of('10.01').multiply('1.5').toString()).toBe('15.02');
    expect(Money.of('100.00').multiply('0.015').toString()).toBe('1.50');
  });

  it('creates zero and subtracts amounts', () => {
    expect(Money.zero().toString()).toBe('0.00');
    expect(Money.of('10.00').subtract(Money.of('2.50')).toString()).toBe('7.50');
    expect(Money.of('5.00').subtract(Money.of('10.00')).toString()).toBe(
      '-5.00',
    );
  });

  it('does not mutate existing instances', () => {
    const original = Money.of('10.00');
    const sum = original.add(Money.of('2.50'));
    const difference = original.subtract(Money.of('4.00'));
    const product = original.multiply('2');

    expect(original.toString()).toBe('10.00');
    expect(sum.toString()).toBe('12.50');
    expect(difference.toString()).toBe('6.00');
    expect(product.toString()).toBe('20.00');
  });

  it('compares amounts', () => {
    const small = Money.of('5.00');
    const large = Money.of('10.00');
    const same = Money.of('5.0');

    expect(small.isLessThan(large)).toBe(true);
    expect(small.isLessThan(same)).toBe(false);
    expect(large.isGreaterThan(small)).toBe(true);
    expect(large.isGreaterThan(same)).toBe(true);
    expect(small.isLessThanOrEqual(same)).toBe(true);
    expect(small.isLessThanOrEqual(Money.of('4.99'))).toBe(false);
    expect(small.equals(same)).toBe(true);
    expect(small.equals(large)).toBe(false);
    expect(Money.zero().isNegative()).toBe(false);
    expect(small.isNegative()).toBe(false);
    expect(Money.of('-0.01').isNegative()).toBe(true);
  });

  it('throws for invalid inputs', () => {
    expect(() => Money.of('')).toThrow();
    expect(() => Money.of('   ')).toThrow();
    expect(() => Money.of('not-a-number')).toThrow();
    expect(() => Money.of('NaN')).toThrow();
    expect(() => Money.of('Infinity')).toThrow();
    expect(() => Money.of(Number.NaN)).toThrow();
    expect(() => Money.of(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => Money.of({ toString: () => 'invalid' })).toThrow();
    expect(() => Money.of('1.00').multiply('invalid')).toThrow();
    expect(() => Money.of('1.00').multiply(Number.NaN)).toThrow();
  });
});
