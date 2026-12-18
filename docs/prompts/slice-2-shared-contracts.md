Role: Senior NestJS/TypeScript engineer in the PayLink repo (NestJS 11, Prisma 7 CJS client in generated/prisma, Node 24, Jest).

Context: Phase 2, slice 2 (shared contracts). Teammates code against these ports and fakes, so exact names and signatures matter. Create branch feat/shared-contracts from the current branch (feat/foundation-schema). Before coding read docs/CONTRACTS.md, docs/decisions.md, docs/adr/002-module-communication.md, docs/glossary.md, and match the import and style conventions of src/prisma. If docs/phase-2-plan.md exists, this prompt wins on any conflict; log the conflict in docs/decisions.md.

Task: create under src/shared (pure TypeScript; only decimal.js as new dependency; @nestjs/common only in clock.ts and event-bus.ts):
1. money.ts: class Money wrapping decimal.js cloned with ROUND_HALF_UP. Static of(string | number | {toString(): string}), zero(). Methods add, subtract, multiply(string | number), isLessThan, isGreaterThan, isLessThanOrEqual, equals, isNegative, toString() (always 2 decimals, half up). Immutable. Throws on NaN or invalid input.
2. errors.ts: DomainError(code, message) and InvalidTransitionError, InsufficientFundsError, IdempotencyConflictError, NotFoundError, ForbiddenError, BusinessRuleError (carries rule and reason).
3. events.ts: DomainEvent {type, occurredAt: string ISO}. PaymentCompleted, PaymentFailed, PaymentRefunded each {type, paymentId, reference, userId, billAmount: string, fee: string, channel: 'APP' | 'AGENT_TERMINAL', reason?: string, occurredAt}. SettlementFileReceived {type, settlementId, billerCode, date, occurredAt}. Amounts are strings so events survive a broker.
4. clock.ts: ClockPort {now(): Date}, SystemClock (@Injectable).
5. event-bus.ts: EventBusPort {publish(event), subscribe(type, handler)} and InProcessEventBus (@Injectable). publish awaits all handlers for that type; a throwing handler must not stop the others and its error is logged.
6. ports.ts: interfaces below plus Symbol tokens WALLET_PORT, CATALOG_PORT, FEE_PORT, FRAUD_PORT, PAYMENT_QUERY_PORT, BILLER_GATEWAY_PORT, PAYMENT_RESULT_PORT, AUDIT_PORT, COMMISSION_PORT, EVENT_BUS_PORT, CLOCK_PORT.
   type BillerOutcome = 'CONFIRMED' | 'REFUSED' | 'ACCEPTED_ASYNC' | 'TIMEOUT'
   type StatusQueryOutcome = 'CONFIRMED' | 'REFUSED' | 'NOT_FOUND' | 'PENDING'
   WalletPort: getBalances(userId): {available: Money, held: Money}; hold({userId, paymentId, amount}): void; releaseHold(paymentId): void; charge(paymentId): void; creditFeeIncome(paymentId, amount): void; creditCommission({agentUserId, paymentId, amount}): void; refund({paymentId, amount, approvedBy, reason}): void; topUp({userId, amount, source: 'CARD' | 'AGENT_CASH', actorId}): void
   CatalogPort: getService(serviceId): {serviceId, billerCode, requiredFields: string[], minAmount: Money, maxAmount: Money, active: boolean}
   FeePort: calculateFee({billerCode, amount, at}): Money; calculateCommission(fee): Money; getLimits(verificationLevel: 'BASIC' | 'VERIFIED'): {daily, minSingle, maxSingle: Money}
   FraudPort: check({userId, billAmount, fee, at}): {passed: true} | {passed: false, rule: string, reason: string}
   PaymentQueryPort: countAttemptsSince(userId, since): number; sumSpentToday(userId, utcDayStart): Money
   BillerGatewayPort: inquiry({billerCode, fields}): {amountDue: Money}; pay({billerCode, reference, fields, amount}): {outcome: BillerOutcome, billerReference?, reason?}; queryStatus({billerCode, reference}): {outcome: StatusQueryOutcome}
   PaymentResultPort: applyBillerResult({reference, outcome: 'CONFIRMED' | 'REFUSED', source: 'CALLBACK' | 'RETRY' | 'SETTLEMENT', reason?}): 'APPLIED' | 'IGNORED_DUPLICATE'
   AuditPort: record({actor, action, entityType, entityId, reason, at?, details?}): void
   CommissionPort (new): credit({agentUserId, paymentId, amount}): void
   All methods return Promises.
7. config/business-rules.ts: BusinessRules interface, DEFAULT_BUSINESS_RULES, BUSINESS_RULES token. Values: daily limit BASIC 5000.00 and VERIFIED 30000.00, minSingle 5.00, maxSingle 10000.00, fixedFee 2.50, mobilePercentage 1.5, mobileMinimumFee 1.00, internet tiers 2.00 up to and including 200.00 and 4.00 above, commissionPercentage 40, velocityMaxAttempts 5, velocityWindowSeconds 60, velocityBlockMinutes 10, billerTimeoutMs 10000, unknownRetryDelaysMinutes [1, 5, 15], notificationMaxAttempts 3. Money values as strings.
8. testing/: in-memory fakes InMemoryWallet (implements WalletPort; balances derived from an insert-only entry list; hold throws InsufficientFundsError when available is too low; hold, release, charge are idempotent per paymentId), FakeBillerGateway (scripted outcome per call, records calls), FakeFee, FakeFraud, FakeCatalog, InMemoryAudit (records entries), FakeCommission, FakePaymentQuery, FixedClock.
9. index.ts re-exporting everything.

Constraints:
- No comments in code. Class-based encapsulation. Use the exact names above. Money never as number.
- Do not touch prisma/, existing src files, or CI. Do not change the Jest config unless required; if you do, log why.
- Do not commit untracked files (.agents, .claude, .windsurf, PDFs, skills-lock.json).
- TDD for Money, InProcessEventBus and InMemoryWallet: for each, make three commits in order: "test: failing tests for X (red)", "feat: X (green)", "refactor: X". Other files: one commit each. End every commit message with "(AI: opencode)". Do not push.
- Tests to cover: Money (0.1 + 0.2 = 0.30, 1.005 rounds to 1.01, 2.675 rounds to 2.68, immutability, comparisons, invalid input throws); event bus (multiple subscribers, ordering, isolated handler failure, no subscribers); wallet (hold, release, charge, insufficient funds, idempotency, balances equal the sum of entries).

Logging (do before the final commit):
- docs/CONTRACTS.md: add a dated row for the new shared ports, events (string amounts), CommissionPort, business-rules config, and fakes. Affected: all modules.
- docs/decisions.md: add D-015 (only PaymentFailed is published after the automatic FAILED to REFUNDED; PaymentRefunded is reserved for support-approved refunds of completed payments), D-016 (CommissionPort: Fees implements it, writes the Commission row and calls WalletPort.creditCommission; Payments calls it), D-017 (event handler errors are isolated; event amounts are strings; Money rounds half up). Add any further decision you make.
- docs/process-log.md: add a dated entry under Eyad: finished, blockers, changes others depend on, next.
- Save this entire prompt verbatim to docs/prompts/slice-2-shared-contracts.md.
- docs/prompt-log.md: append one row in the existing 7-column format (use <br> for line breaks). Date today, Author Eyad, Stage Code, Tool "opencode (name the model you are running as)". Prompt cell: the Role, Context and Task header lines verbatim, then "Full prompt: docs/prompts/slice-2-shared-contracts.md". Summary of answer: what you built. Verdict: list truthfully every mistake you made and fixed while working (failing tests, wrong assumptions, deviations), then end with "Pending: Eyad's review".

Verification: npm run lint, npm test and npm run build all pass. Report coverage for src/shared/money.ts.
Output: a short summary of files created, test count, deviations from this prompt, and open questions. Do not push.
