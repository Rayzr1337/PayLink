Role: Senior NestJS/TypeScript engineer in the PayLink repo (NestJS 11, Node 24, Jest, hexagonal modules).

Context: Phase 2, slices 3 and 4 (Payments core). Branch feat/payments-core from feat/shared-contracts. Read docs/CONTRACTS.md, docs/decisions.md, docs/adr/001 to 003, docs/patterns/state.md and src/shared (Money, ports, events, errors, testing fakes). Reuse them; do not change signatures in src/shared. If a port is insufficient, stop and list the gap in your final report instead of editing it.

Task: create src/modules/payments/{domain,application,testing}. No Prisma imports and no persistence implementation in this slice (that is slice 5). No controllers (slice 6).

DOMAIN (pure TypeScript):
1. payment-status.ts: enum PaymentStatus INITIATED, FUNDS_HELD, SENT_TO_BILLER, COMPLETED, FAILED, UNKNOWN, REJECTED, REFUNDED (own enum; the repository maps to Prisma later).
2. State pattern: abstract PaymentState with one class per status. Allowed transitions only: INITIATED to FUNDS_HELD or REJECTED; FUNDS_HELD to SENT_TO_BILLER; SENT_TO_BILLER to COMPLETED, FAILED or UNKNOWN; UNKNOWN to COMPLETED or FAILED; FAILED to REFUNDED; COMPLETED to REFUNDED. REJECTED and REFUNDED have no exits. Anything else throws InvalidTransitionError.
3. payment.ts: Payment entity holding id, reference, userId, agentUserId (optional), serviceId, billerCode, channel, idempotencyKey, requestHash, billAmount (Money), fee (Money), customerInputs (Record<string,string>), status, billerReference (optional), createdAt, and an in-memory history. transitionTo(next, reason) validates through the state object, appends a history entry {from, to, reason, at}; empty reason throws (decision D-004). Expose total() = billAmount + fee, isFinal(), previousStatus, and pendingHistory entries not yet persisted.

APPLICATION:
4. payment-repository.ts: interface PaymentRepository and token PAYMENT_REPOSITORY: create(payment) (throws DuplicatePaymentError on the same userId and idempotencyKey), save(payment, expectedStatus) as a compare-and-set that throws ConcurrentTransitionError when the stored status differs from expectedStatus, findByReference, findByIdempotency(userId, key), countCreatedSince(userId, since), sumTotalsSince(userId, since) counting only FUNDS_HELD, SENT_TO_BILLER, UNKNOWN and COMPLETED payments as billAmount + fee.
5. testing/in-memory-payment-repository.ts implementing it faithfully (including both errors), plus a PaymentQuery implementation of PaymentQueryPort over it.
6. payment-service.ts: class PaymentService implements PaymentResultPort, injected only through the ports and tokens from src/shared and PAYMENT_REPOSITORY.
 pay(command {userId, serviceId, customerInputs, billAmount, channel, agentUserId?, idempotencyKey}) returns PaymentResult {reference, status, message, billAmount, fee, total} as strings:
 - requestHash = sha256 of serviceId, sorted customerInputs and billAmount. Existing payment for (userId, idempotencyKey): hash differs means IdempotencyConflictError; same hash returns the stored payment's result with no new rows or ledger entries. Repository DuplicatePaymentError (race) means re-read and return the stored result.
 - Reference PL-YYYYMMDD-XXXXXXXX (uppercase hex, crypto random, UTC date from ClockPort), unique.
 - Load service via CatalogPort. Inactive means BusinessRuleError. Create the payment INITIATED and persist it before any other check. Required customer input fields missing, or billAmount outside the service min and max, means REJECTED with a clear reason.
 - fee from FeePort.calculateFee. FraudPort.check after the payment is created (so the current attempt counts). Failure means REJECTED with the rule's reason.
 - WalletPort.hold for total (bill + fee). InsufficientFundsError means REJECTED ("Insufficient available balance"). Then FUNDS_HELD and SENT_TO_BILLER, each persisted with save(payment, expectedStatus) before calling the biller.
 - BillerGatewayPort.pay with amount = billAmount (never the total). CONFIRMED completes. REFUSED fails. TIMEOUT or any thrown error from the gateway means UNKNOWN, money stays held, no event, message says it is being processed. ACCEPTED_ASYNC leaves SENT_TO_BILLER.
 - complete(): transition COMPLETED, then walletPort.charge, creditFeeIncome(fee), and when channel is AGENT_TERMINAL with an agentUserId: CommissionPort.credit with FeePort.calculateCommission(fee) amount; then publish PaymentCompleted.
 - fail(reason): transition FAILED, WalletPort.releaseHold, transition REFUNDED (reason "Hold released after biller refusal"), publish only PaymentFailed (decision D-015).
 - When save throws ConcurrentTransitionError, another actor already resolved the payment: re-read and return its current result without repeating side effects.
 applyBillerResult({reference, outcome, source, reason?}): payments in SENT_TO_BILLER or UNKNOWN move to COMPLETED (CONFIRMED) or FAILED then REFUNDED (REFUSED), with the same side effects. Final payments, other states, or a lost compare-and-set return IGNORED_DUPLICATE and write an AuditPort entry (action DUPLICATE_RESULT_IGNORED, with source). Unknown reference throws NotFoundError. An UNKNOWN payment is never refunded unless the result is REFUSED.
 getByReference(reference) returns the PaymentResult or throws NotFoundError.

TESTS (Jest, no Prisma, use fakes from src/shared/testing and your in-memory repository):
 - State: every legal transition, every illegal one (full matrix), reason required, history recorded, UNKNOWN to REFUNDED illegal.
 - pay: success, hold failure, fraud rejection, service inactive, missing inputs, out-of-range amount, refusal (released, REFUNDED, only PaymentFailed published), timeout (UNKNOWN, held, no event), gateway throws (UNKNOWN), async accepted, agent commission paid only for AGENT_TERMINAL, biller receives billAmount not total.
 - Hard case 1: same idempotency key twice sequentially and with Promise.all gives one payment, one HOLD, one CHARGE, same reference; same key with different amount gives IdempotencyConflictError.
 - Hard case 6: two simultaneous CONFIRMED results for a TopUpNet-style payment produce one COMPLETED, one CHARGE, one IGNORED_DUPLICATE and an audit entry.
 - Unknown resolved by RETRY confirmed completes; Unknown resolved by SETTLEMENT refused fails and releases the hold.
 - Simulate a lost compare-and-set race between pay and applyBillerResult.

Constraints: no comments in code; class-based; Money only (never number); exact names above; additive edits only; do not touch prisma/, CI, or src/shared signatures; do not commit the untracked agent folders or PDFs; no new dependencies (node:crypto is fine).
Commits: TDD with separate red, green and refactor commits for (a) the State pattern domain and (b) PaymentService pay flow; other files one commit each. End every commit message with "(AI: opencode)". Do not push.

Logging before the final commit:
 - Save this prompt verbatim to docs/prompts/slice-3-4-payments-core.md.
 - docs/prompt-log.md: append one row in the existing 7-column format (<br> for line breaks): Date today, Author Eyad, Stage Code, Tool "opencode (state the model you run as)", Prompt = the Role, Context and Task header lines plus "Full prompt: docs/prompts/slice-3-4-payments-core.md", Summary of answer, Verdict listing truthfully every mistake you made and corrected, ending "Pending: Eyad's review".
 - docs/decisions.md: add D-021 onward for each decision you make (gateway errors become UNKNOWN, fraud runs after creation so the current attempt counts, compare-and-set concurrency, event on failure, anything else).
 - docs/CONTRACTS.md: note that Payments implements PaymentResultPort and PaymentQueryPort, and list any port gap you found.
 - docs/patterns/state.md: fill its sections with facts only (problem, the files, how the transitions are enforced, tests). Leave "AI refactoring prompt" and "Critique" as TODO for Eyad; do not invent them.
 - docs/process-log.md: dated entry under Eyad.

Verification: npm run lint, npm test and npm run build pass. Report coverage for src/modules/payments/domain and the number of tests.
Output: files created, test count, deviations, port gaps, open questions. Do not push.
