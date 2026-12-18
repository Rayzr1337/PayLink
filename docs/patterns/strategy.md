# Pattern: Strategy (Fees module)

## Problem it solves

Fee calculation varies by configured rule: fixed amount, percentage with a minimum, tiered fee, or a zero-fee promotion for one biller during a UTC interval. Keeping these branches in one calculator makes adding or changing fee behavior expand the same decision function. `FeeStrategy` gives each calculation its own implementation, while `FeeStrategySelector` chooses the implementation from the biller's configuration.

## Code before

The pre-refactor calculator is available at [`49e805c^`](https://github.com/Rayzr1337/PayLink/commit/49e805cb4aa92ed349489387aa722e5813b42967^). It used inline branches:

```ts
if (promotion && promotion.billerCode === input.billerCode &&
    isWithinWindow(input.at, promotion.startAtUtc, promotion.endAtUtc)) {
  return Money.of('0.00');
}
if (rule.type === 'FIXED') return rule.amount;
if (rule.type === 'PERCENTAGE') {
  const calculated = input.amount.multiply(toPercentageFactor(rule.percentage));
  return calculated.isLessThan(rule.minFee) ? rule.minFee : calculated;
}
for (const tier of rule.tiers) {
  if (tier.upToAmount === null || input.amount.isLessThanOrEqual(tier.upToAmount)) {
    return tier.fee;
  }
}
```

## AI prompt and answer evidence

The exact refactoring prompt and answer transcript were not preserved in the prompt log. The repository records the failing fee tests in `6e2469e`, the fee-calculation implementation in `a8becbf`, and the Strategy extraction in `49e805c`. The refactor moved rule-specific calculations into `FixedFeeStrategy`, `PercentageFeeStrategy`, `TieredFeeStrategy`, and `PromotionFeeStrategy`, selected by `FeeStrategySelector`; this summary is based on the code diff, not a quoted AI response.

## Critique and trade-offs

- The extracted strategies retain the shared `Money` arithmetic and the promotion's half-open `[startAtUtc, endAtUtc)` interval.
- `TieredFeeStrategy` evaluates tiers in supplied order. Production mapping sorts and validates persisted tiers, but callers that construct `FeeCalculationConfig` directly must also provide ordered tiers.
- The selector constructs a strategy for each calculation rather than caching strategy instances. This keeps the implementation simple; no performance measurement currently justifies caching.
- No transcript survives to support claims about the AI's original reasoning or rejected suggestions.

## Final code and tests

- [`fee-strategy.ts`](../../src/modules/fees/domain/fee-strategy.ts)
- [`fee-strategy-selector.ts`](../../src/modules/fees/domain/fee-strategy-selector.ts)
- [`fee-calculator.ts`](../../src/modules/fees/domain/fee-calculator.ts)
- [`fee-calculator.spec.ts`](../../src/modules/fees/domain/fee-calculator.spec.ts)
- Related strategy-selection and persistence tests are under `src/modules/fees`.

The tests cover fixed and percentage fees, minimum fee and rounding boundaries, tier thresholds, promotion start/end boundaries, fallback outside the promotion interval, and fee calculation through the application service.

## Folders

| Pattern | Folders |
|---|---|
| Strategy | `src/modules/fees/domain/fee-strategy.ts`, `src/modules/fees/domain/fee-strategy-selector.ts`, `src/modules/fees/domain/fee-calculator.ts` |
