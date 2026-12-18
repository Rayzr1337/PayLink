Role: Senior NestJS engineer working for Eyad, owner of PayLink Payment Processing. Follow the versions and conventions actually present in the repository; do not assume versions stated in older notes.

Context: Phase 2 PayLink. Payment core and persistence are merged into main, but the Payments API is absent and PaymentsModule is not imported by AppModule. Completed-payment support refunds are not implemented. The current event bus is in-process only; RabbitMQ, a worker entry point, and notification/reconciliation consumers are absent. PaymentService commits terminal payment status before wallet side effects, so a failed charge or hold release can leave payment state and ledger out of sync. The biller-integration/callback and deploy work is on separate branches; do not duplicate another owner’s work.

Task: Finish the remaining Eyad-owned Payment Processing and architecture responsibilities on a feature branch, without pushing.

Before coding:
- Verify whether the payment-persistence commits are in origin/main. Create feat/payments-api from origin/main if they are; otherwise branch from origin/feat/payments-persistence.
- Read AGENTS.md; all files under src/modules/payments and src/shared; docs/CONTRACTS.md, docs/decisions.md, docs/adr/001-architecture-style.md through 003, docs/patterns/state.md, and package.json.
- Search all branches for existing identity decorators, role guards, exception filters, module providers, biller callbacks, RabbitMQ/event-bus implementations, and payment/refund APIs. Reuse valid existing work; do not assume main contains all branch work.
- Use the supplied Phase 2 brief and repository documents as requirements. The assignment PDFs and docs/phase-2-plan.md may not exist in the checkout; do not invent their contents.
- Confirm exact dependency versions from package.json. If adding dependencies, first check the supported advisory database for the package, version, and ecosystem.

1. Payments API
Implement the Payments API in src/modules/payments/api with DTOs in *.dto.ts files:
- POST /payments/inquiry: use CatalogPort, BillerGatewayPort.inquiry, and FeePort.calculateFee; return billAmount, fee, total as strings. Inactive service or missing required inputs must raise BusinessRuleError. Do not create a payment.
- POST /payments: require Idempotency-Key (400 if missing); accept {serviceId, customerInputs, billAmount, onBehalfOfUserId?}. Use APP by default. Only AGENT may set onBehalfOfUserId; debit the named customer’s wallet, set channel AGENT_TERMINAL and agentUserId to the caller. Other roles receive 403. Return 201 for every newly created payment, including REJECTED. A matching idempotent retry returns the original result with 200; a key reused with different details returns 409.
- GET /payments/{reference}: allow the owner, SUPPORT, or ADMIN only.
- GET /support/payments/{reference}: SUPPORT or ADMIN only. Return payment details, ordered status history and reasons, ledger entries through LEDGER_QUERY_PORT, and audit entries through AUDIT_QUERY_PORT. Use PaymentService/repository methods and ports; never query another module’s Prisma models or tables.
- Reuse existing x-user-id identity, roles guard/decorator, and domain exception filter if present. If absent, implement shared HTTP utilities under src/shared/http: CurrentUser decorator, Roles decorator, RolesGuard, DomainExceptionFilter.
- Map NotFoundError to 404, ForbiddenError to 403, IdempotencyConflictError and InvalidTransitionError to 409, BusinessRuleError and InsufficientFundsError to 422. Include {code, message, rule?, reason?} where relevant. Unexpected errors return 500 without internal details.
- Use Swagger decorators where the installed version supports them; document x-user-id and Idempotency-Key.

2. Completed-payment refunds
Implement customer refund requests and support approval for COMPLETED payments only:
- A customer may request a refund only for their own COMPLETED payment, with a required reason. Support/Admin may approve; enforce role checks and prevent duplicate or concurrent approvals from causing multiple refunds.
- Approval calls WalletPort.refund for billAmount + serviceFee, transitions COMPLETED to REFUNDED, records status history and audit, and publishes PaymentRefunded. Do not reverse FEE_INCOME or COMMISSION, and do not call the biller for a refund.
- Resolve the existing D-014 conflict: RefundRequest is required by the Phase 2 assignment but absent from the ER diagram/schema. Make and record the smallest defensible decision; update schema, migration, ER diagram, and docs/CONTRACTS.md together. Add focused tests for invalid status, wrong owner/role, duplicate request/approval, and successful approval. Do not weaken the existing state machine.

3. Money-operation failure safety
Fix the partial-failure risk in PaymentService. Do not persist a terminal payment state and then leave wallet side effects unrecoverable.
- Inspect the existing Prisma transaction runner/context and module boundaries first. Prefer one database transaction for payment status/history, wallet ledger movements, and their audit records when the existing design supports it.
- If atomic execution is not compatible with current ports, introduce the smallest explicit, idempotent recovery mechanism; do not hide failures with broad catches or success-shaped fallbacks.
- Add fault-injection tests for charge/release/audit failures and verify retries cannot double-charge, lose a hold, or leave a terminal state inconsistent with its ledger. Biller network calls must remain outside database transactions.

4. Event bus and worker infrastructure
Implement Eyad-owned event infrastructure, without implementing Notifications or Reconciliation business logic owned by other teammates:
- Keep EventBusPort selection configurable: InProcessEventBus remains available; add a RabbitMQ-backed implementation and Compose service with appropriate durable delivery, acknowledgement, and failure behavior.
- Add src/worker.ts and the worker container only if the existing module structure can host them correctly. Inspect branch work first; do not copy/reimplement another owner’s unmerged changes.
- If notification or reconciliation consumers are absent, do not create fake production consumers. State exactly what is missing and what must be supplied by their owners before the worker can be considered complete.
- Do not claim callback completion unless TopUpNet callback delivery reaches the real PaymentResultPort. Where the existing callback implementation is only on another branch, document that dependency and add the appropriate integration test after verifying the branch contents.
- Do not edit CI workflow or deployment logic owned by David.

5. Tests (write failing tests first)
Use existing test patterns, fakes, and in-memory repositories. Use Supertest if available; otherwise use Nest testing modules and direct controller calls. Cover:
- Inquiry success, inactive service, missing inputs, and 422 mapping.
- Payment success, 201 REJECTED for insufficient funds, missing Idempotency-Key (400), same key/details returns the same reference with 200, changed details returns 409.
- Agent-on-behalf-of sets the channel and agent identity; non-agent use returns 403.
- Owner access and denial for another customer; support endpoint role enforcement and inclusion/order of history, ledger, and audit.
- Every exception mapping and a 500 response that reveals no internals.
- Refund request and approval cases from section 2.
- Duplicate TopUpNet callback reaches PaymentService once for effects, ignores and audits the duplicate, and returns 200 for both deliveries, when the callback code is available in the branch.
- Failure-injection/recovery cases from section 3.
- Event bus selection and worker delivery/acknowledgement behavior that can be tested without requiring a live external service; add focused broker integration tests only if the repository’s test setup supports them.

6. Wiring and provider gaps
PaymentsModule must register the controller and import modules that export real implementations of required ports. Use SystemClock and InProcessEventBus where appropriate. Never bind production ports to test fakes.
Import PaymentsModule into AppModule only when every required provider resolves. Otherwise leave AppModule unchanged and report each unresolved token by name and owning module/branch dependency. Do not invent business rules or implementations for missing CatalogPort, FeePort, FraudPort, BillerGatewayPort, CommissionPort, WalletPort, audit/query ports, or other dependencies.

7. Documentation and process
- Complete docs/patterns/state.md using real evidence from commit history and prompt/process logs: problem, actual code-before reference, exact prompt if preserved, answer summary, honest critique, final code links, and folders. Do not fabricate an AI answer or a pre-refactor implementation; label evidence that was not preserved.
- Save this prompt verbatim as docs/prompts/slice-6-payments-api-and-remaining-eyad-work.md.
- Append one row to docs/prompt-log.md in the existing seven-column format: current date, Eyad, Code, “opencode (<actual model used; do not guess>)”, prompt summary plus the prompt-file path, answer summary, and a truthful verdict listing mistakes corrected; end the verdict with “Pending: Eyad’s review”.
- Add numbered decisions after the current highest D-number for refund-request schema/behavior, HTTP statuses and authorization, error mapping, and any dependency or transaction-boundary changes.
- Add dated CONTRACTS.md rows for endpoints, roles/headers, schema changes, event/broker contracts, and any tokens still lacking real providers.
- Add a dated Eyad entry to docs/process-log.md describing completed work, blockers, contracts changed for others, and next steps.
- Do not edit docs/hard-cases.md, final report, demo, or another owner’s pattern notes; those belong to other responsibilities. Provide the test evidence and tracker updates needed by their owners.

Constraints:
- Keep domain code free of NestJS and Prisma imports.
- Money uses the shared Money type; API/event money values are decimal strings, never JavaScript numbers.
- Preserve module data ownership and allowed state transitions. Every money movement and admin action must be audited.
- Do not modify .github/workflows, unrelated modules’ business logic, or existing assignments’ untracked files.
- Do not touch .agents, .claude, .windsurf, PDFs, or skills-lock.json.
- Do not push.

Commits:
- Use separate red, green, and refactor commits for the inquiry behavior, payment controller behavior, refund behavior, and any new transaction-safety behavior.
- Use separate commits for the exception filter and wiring.
- End every commit message with “(AI: opencode)”. Do not amend existing commits.

Verification:
Run npm run lint, npm test, npm run build, and npm run test:int. Use the repository’s documented test database setup; do not reset or delete existing databases. Report unavailable infrastructure or skipped tests accurately.

Final report:
List implemented endpoints and role/header requirements; commits and test counts; unresolved real-provider tokens; RabbitMQ/worker and callback integration status; any open schema/transaction decisions; and deliverables that remain blocked on other owners’ work.
