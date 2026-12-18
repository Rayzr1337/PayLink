# Pattern: Chain of Responsibility (Fraud module)

## Problem it solves

Fraud evaluation combines independent checks: blocked-account status, velocity, daily spend, and single-payment limits. `RuleChain` evaluates these handlers in a defined order and returns the first rejection, so a failed payment has one deterministic rule and reason. Each rule can be tested independently and the chain can be extended without putting all checks in `FraudService`.

## Code before

The parent of the Chain implementation, `f3031d0^`, contains no working plain fraud implementation: `fraud-rules.ts` exports placeholder functions that throw `not implemented`, and `FraudService.check` is also a stub. This was therefore an implementation of fraud behavior using the pattern, not a refactor of a functioning chain-free fraud flow. The parent snapshot is available at [`f3031d0^`](https://github.com/Rayzr1337/PayLink/commit/f3031d01c245d9c9b1fddaf2cedd1653094e8662^).

## AI prompt and answer evidence

The exact prompt and answer transcript for the Chain change were not preserved in `docs/prompts/` or `docs/prompt-log.md`. The red test commit is `77c1e7e`; commit `f3031d0` adds the individual rules and `RuleChain`. The answer summary here is derived from that code diff and test suite, not a transcript.

## Critique and trade-offs

- The order is behavior: blocked account, velocity, daily limit, then single-payment limit. Tests explicitly verify this order and that evaluation stops at the first rejection.
- Fail-fast evaluation reports one rule at a time. That keeps the payment result deterministic, but does not aggregate multiple simultaneous reasons.
- The implementation does not prove that the configured order is universally correct for every future rule; adding a rule requires an explicit placement decision and corresponding tests.
- Because the earlier code was unimplemented, there is no evidence that the new chain preserved an existing fraud behavior. Its behavior must be assessed against requirements and tests instead.

## Final code and tests

- [`rule-chain.ts`](../../src/modules/fraud/domain/rule-chain.ts)
- [`fraud-rule.ts`](../../src/modules/fraud/domain/fraud-rule.ts)
- [`fraud-rules.ts`](../../src/modules/fraud/domain/fraud-rules.ts)
- Individual handlers: `blocked-account.rule.ts`, `velocity.rule.ts`, `daily-limit.rule.ts`, and `single-payment.rule.ts`
- [`fraud-rules.spec.ts`](../../src/modules/fraud/domain/fraud-rules.spec.ts)

The domain tests cover each handler's threshold behavior, configurable velocity thresholds, exact time boundaries, and ordered stop-at-first-failure behavior.

## Folders

| Pattern | Folders |
|---|---|
| Chain of Responsibility | `src/modules/fraud/domain` |
