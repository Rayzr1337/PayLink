# PayLink Part C4 — Complete Prompt Log

Consolidated prompt log for the December 18, 2026 C4 delivery (`fees`, `fraud`, `biller-catalog`, and `reconciliation`), including every RED / GREEN / REFACTOR variant from the session. Replace or append commit SHAs and output links as you match them.

---

## P0. Repo Orientation (Run Once)

```text
Role: Senior TypeScript engineer joining the PayLink repo.
Task: Read-only orientation. Do not create or edit any file.
1. Read src/shared (Money, ports, events, testing fakes, config) and list the exact exported names and signatures of: Money, FeePort, FraudPort, PaymentQueryPort, PaymentResultPort, AuditPort, CatalogPort, EventBusPort, and any accounts-wallet port with account block or verification-level methods.
2. List the in-memory fakes available in src/shared/testing and their constructors.
3. List the existing files in src/modules/fees, fraud, biller-catalog, reconciliation.
4. Show the jest config and the commands for unit tests, a single file, and tsc.
5. List anything from my C4 spec that these shared files do NOT provide (missing methods or fields). Do not invent them.
Output: a concise table. End with "Missing from shared files:" and the list.
```

---

## Fees (`feat/fees-strategies`)

### P1. Fees: RED

```text
Role: Senior TypeScript engineer doing strict TDD for PayLink Part C4 (fees).
Context: GEMINI.md, docs/phase-2-plan.md (A4, A5, C4 Fees), docs/c4-expected-values.md (use these numbers exactly).
Task: RED step only. In src/modules/fees/domain, write Jest tests for fee and commission calculation: fixed (electricity, water), percentage with minimum (mobile top-up), tiered (internet, boundary 200.00 vs 200.01), promotion (window start and end boundaries, other biller, outside window), and commission rounding. The fee config is passed in by the test (no hardcoded business values in the production code). Use the real Money API.
Constraints: tests only plus the smallest empty stubs/types needed to compile (functions that throw new Error('not implemented')). Do not implement logic. Do not use the Strategy pattern yet.
Verification: run the fees tests; show that each fails because of "not implemented" or an assertion, and run tsc.
Output: test files, stubs, failing output, and the list of boundaries covered.
```
- Suggested commit: `test: failing test for fees (red) (AI: Gemini)`

### P2. Fees: GREEN

```text
Role: same as P1.
Task: GREEN step only. Make the existing fees tests pass with the smallest, plainest code: one function with if/else on rule type is fine. Do NOT introduce FeeStrategy, a selector, or any pattern. Do not edit the spec files.
Constraints: domain is pure TypeScript, Money only, no hardcoded numbers (everything from the config object), half-up rounding.
Verification: run fees tests and tsc; paste the output.
Output: changed files, output, assumptions, edge cases not covered.
```
- Suggested commit: `feat: fee calculation (green) (AI: Gemini)`

### P3. Fees: REFACTOR to Strategy (`docs/patterns/strategy.md`)

```text
Role: Senior TypeScript engineer.
Context: src/modules/fees/domain contains a working fee calculator using if/else (tests are green). Business rules: FIXED, PERCENTAGE with minimum, TIERED, PROMOTION (0 fee for a chosen biller inside a window, otherwise delegate).
Task: Refactor to the Strategy pattern: a FeeStrategy interface, FixedFeeStrategy, PercentageFeeStrategy, TieredFeeStrategy, PromotionFeeStrategy (wraps another strategy), and a FeeStrategySelector that picks by FeeRule type and promotion window. Keep commission calculation separate.
Constraints: behavior and all existing tests unchanged and green; do not edit spec files; domain stays free of Nest/Prisma; Money only; keep it simple, no extra abstractions (no factories of factories, no generics beyond what is needed).
Output: the new files, a summary of what changed and why, and anything you considered but left out.
```
- Suggested commit: `refactor: fees to Strategy (AI: Gemini)`

### P4. Fees: FeePort Implementation, Admin Endpoints, Config

```text
Role: Senior NestJS and Prisma engineer.
Context: GEMINI.md, plan C4 Fees, FeePort and AuditPort from src/shared/ports (read the real signatures), schema.prisma models FeeRule, FeeTier, LimitConfig (read them; do not edit the schema).
Task: In src/modules/fees/application, infrastructure, api: implement FeePort (calculateFee, calculateCommission, getLimits) reading FeeRule, FeeTier, LimitConfig through a repository interface in application and a Prisma implementation in infrastructure. Add GET and PUT /admin/fee-rules and /admin/limits (ADMIN role only, swagger decorated, DTO validation, AuditPort.record with a required reason). Write unit tests with an in-memory repository first, and one integration test against the paylink_test database for the Prisma repository.
Constraints: TDD (show failing tests first, then implementation); no schema changes; if a column you need is missing, stop and tell me.
Verification: run unit and integration tests for fees plus tsc.
Output: tests, implementation, endpoint list, and uncovered edge cases.
```

---

## Fraud (`feat/fraud-support-endpoints`)

### P5. Fraud: RED

```text
Role: Senior TypeScript engineer, strict TDD, PayLink Part C4 (fraud).
Context: GEMINI.md, plan A4, A5, C4 Fraud, docs/c4-expected-values.md, PaymentQueryPort, FeePort, and the account port (read real signatures; if the account status/block methods do not exist, stop and ask).
Task: RED step only. In src/modules/fraud/domain write tests for: BlockedAccountRule (blocked by support, velocity block not expired, velocity block expired), VelocityRule (5 attempts pass, 6th rejected and requests a 10-minute block, window rolling at 60 seconds), DailyLimitRule (BASIC/VERIFIED boundaries: exactly the limit passes, one cent over fails, UTC day start), SinglePaymentRule (min on billAmount, max on billAmount + fee), and the chain order and stop-at-first-failure behavior (later rules are not called). Use fakes for ports.
Constraints: tests plus empty stubs only; do not implement; do not use Chain of Responsibility yet.
Output: failing test output and the boundaries covered.
```
- Suggested commit: `test: failing tests for fraud (red)`

### P6. Fraud: GREEN

```text
Task: GREEN step only for fraud. Make the existing tests pass with the plainest code: a single check function that runs the four checks in order with early returns. No RuleChain or FraudRule interface yet. Do not edit spec files. Limits and window values come from config/ports, never hardcoded. Run fraud tests and tsc and paste output.
```
- Suggested commit: `feat: fraud checks (green)`

### P7a. Fraud: REFACTOR to Chain of Responsibility (`docs/patterns/chain-of-responsibility.md`)

```text
Role: Senior TypeScript engineer.
Context: src/modules/fraud/domain contains a working single-function fraud check (tests green).
Task: Refactor to Chain of Responsibility: a FraudRule interface with check(context), the four rules as separate classes (BlockedAccountRule, VelocityRule, DailyLimitRule, SinglePaymentRule), and a RuleChain that runs them in order and stops at the first failure. Keep the application-level FraudService implementing FraudPort that builds the context from the ports and persists the velocity block through the account port.
Constraints: behavior and tests unchanged and green; domain pure TypeScript; no query of the payments table; keep it simple.
Output: new files, summary, and what you left out.
```
- Suggested commit: `refactor: fraud to Chain of Responsibility`

### P7b. Fraud: Support Block / Unblock Endpoints & Module Wiring

```text
Task: Add POST /support/accounts/{id}/block and /unblock (SUPPORT or ADMIN role, required non-empty reason, swagger decorated, AuditPort.record with actor, action, entity, reason). Tests first: missing reason returns 422, wrong role returns 403, audit entry written, block state saved through the account port. Do not modify the accounts-wallet module. Run tests and tsc.
```
- Session wiring note: Wired `FraudModule` using temporary `InMemoryAccountStatus` and shared-testing fakes pending final app-level integration.

---

## Biller Catalog (`feat/biller-catalog`)

### P8a. Biller Catalog: RED

```text
Role: Senior NestJS and Prisma engineer, strict TDD.
Context: GEMINI.md, plan C4 Biller Catalog, B2 data ownership, CatalogPort signature (read it), schema models Biller and BillerService (read, do not edit).
Task: RED step only. Write tests for: CatalogPort.getService (returns serviceId, billerCode, requiredFields, minAmount, maxAmount, active); a disabled biller or a disabled service returns active false (new payments blocked); an unknown service returns a not-found domain error (404); admin create/patch/disable of billers and services; non-admin gets 403. Use an in-memory repository for unit tests, plus one integration test for the Prisma repository.
Output: failing tests and output. Stop.
```
- Suggested commit: `test: failing tests for biller catalog (red)`

### P8b. Biller Catalog: GREEN

```text
Task: GREEN step for biller-catalog: implement CatalogPort, repositories, and the endpoints GET /billers, GET /billers/{id}/services, POST /admin/billers, PATCH /admin/billers/{id}, POST /admin/billers/{id}/disable, and the same for services (including enable if you add one, with tests). Swagger decorated, AuditPort.record on admin actions, no hardcoded biller data. Run tests and tsc.
```
- Actual run note: Executed with DeepSeek V4.1 Flash 1214 implementing `billerCodeFromName`, `BillerCatalogService`, Prisma mapper/repository, open `BillerCatalogController`, local exception filter, and `BillerCatalogModule` (Swagger decorators and live `*.int-spec.ts` deferred).

### P8c. Biller Catalog: REFACTOR (Session Prompt)

```text
Task (P8c, REFACTOR ONLY): clean up src/modules/biller-catalog without changing behavior. Keep all tests green and unedited. Do: check prisma-biller-catalog.mapper.ts, prisma-biller-catalog.repository.ts, biller-catalog.service.ts, and biller-catalog.controller.ts for any duplicated mapping (Decimal to Money, requiredInputFields JSON parsing, biller.active && service.active) or response shaping and split only if it makes them easier to read; keep billerCodeFromName in application/biller-code.ts as the single source of billerCode derivation; keep BillerCatalogService methods short and BillerCatalogController methods thin; leave biller-catalog-exception.filter.ts and biller-catalog.module.ts alone unless there is obvious dead code. Do not add patterns, registries, factories, or new abstractions.
Do not edit spec files (including *.int-spec.ts), src/shared, prisma/schema.prisma, package.json, or other modules.
Verification: npm.cmd test -- src/modules/biller-catalog, npx.cmd tsc --noEmit, npm.cmd run lint. Report what moved and why in five lines or fewer.
```
- Suggested commit: `refactor: biller catalog cleanup (AI: DeepSeek V4.1 Flash 1214)`

---

## Reconciliation (`feat/reconciliation`)

### P9a. Reconciliation: RED

```text
Role: Senior TypeScript engineer, strict TDD.
Context: GEMINI.md section 5 (reconciliation rules) is the spec; plan A7 settlement CSV format (reference,billerCode,amount,status,paidAt); PaymentResultPort, the payment lookup port that Eyad added (read real signatures; if missing, stop and ask).
Task: RED step only. In src/modules/reconciliation write tests (fake ports) for: PAID + COMPLETED = matched; PAID + FAILED = difference flagged and applyBillerResult NOT called (Hard Case 7); PAID + UNKNOWN = applyBillerResult CONFIRMED with source SETTLEMENT; REFUSED + UNKNOWN = applyBillerResult REFUSED with source SETTLEMENT; amount mismatch flagged; reference unknown to us flagged; our UNKNOWN payments for that biller and date absent from the file go through applyBillerResult REFUSED with source SETTLEMENT; malformed CSV rejected with a clear error; report contains one difference row per problem. Include CSV parsing tests (amounts are decimal strings, parse to Money).
Output: failing output. Stop.
```
- Suggested commit: `test: failing tests for reconciliation (red)`

### P9b. Reconciliation: GREEN

```text
Task: GREEN step: implement the reconciliation service, CSV parser, repository interfaces, and Prisma repositories for SettlementRecord, ReconciliationReport, ReconciliationDifference; POST /admin/reconciliation/settlement-files (csv text + biller code; stores records, calls the service directly, publishes SettlementFileReceived through EventBusPort) and GET /admin/reconciliation/reports/{id}. ADMIN only, swagger decorated, audit entry. Never touch payments tables. Run tests, an integration test for the repositories, and tsc.
```
- Suggested commit: `feat: reconciliation (green)`

### P9c. Reconciliation: REFACTOR

```text
Task (P9c, REFACTOR ONLY): clean up src/modules/reconciliation without changing behavior. Keep all tests green and unedited. Do: split the CSV parser and the per-row matching logic into their own small files or functions with clear names; remove duplication; make the Hard Case 7 branch easy to find and read; keep the service method short. Do not add patterns, registries, factories or new abstractions.
Do not edit spec files, src/shared, package.json or other modules.
Verification: npm.cmd test -- src/modules/reconciliation, npx.cmd tsc --noEmit, npm.cmd run lint. Report what moved and why in five lines or fewer.
```
- Suggested commit: `refactor: reconciliation cleanup`