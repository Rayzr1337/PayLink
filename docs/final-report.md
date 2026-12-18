# PayLink Phase 2 — Finalization Report

## Scope and implementation

The `feat/payments-finalizing` branch wires the Payments API, Accounts and Wallet, Audit, Fees, Fraud, Biller Catalog, Biller Integration, Notifications, and Reconciliation through their module-owned providers. `PaymentsModule` is imported by `AppModule`; Biller Integration's callbacks and retry service use the real Payments `PAYMENT_RESULT_PORT`. Payment status/history, wallet ledger movements, and audit records share the Prisma transaction context; biller network calls remain outside the transaction and events publish after commit.

The Payments API supports:

| Endpoint | Identity and authorization |
| :--- | :--- |
| `POST /payments/inquiry` | `x-user-id`; no payment is created; returns decimal-string `billAmount`, `fee`, and `total`. |
| `POST /payments` | `x-user-id` plus required `Idempotency-Key`; CUSTOMER or AGENT. New payments return `201`; replays return `200`; changed request under the same key returns `409`. AGENT-only `onBehalfOfUserId` sets `AGENT_TERMINAL` and records the agent identity. |
| `GET /payments/{reference}` | `x-user-id`; payment owner, SUPPORT, or ADMIN. |
| `GET /support/payments/{reference}` | SUPPORT or ADMIN; includes ordered status history, ledger entries, and audit entries. |
| `POST /payments/{reference}/refund-requests` | Payment-owning CUSTOMER; only for COMPLETED payments and requires a reason. |
| `POST /support/payments/{reference}/refund-approval` | SUPPORT or ADMIN; refunds bill amount plus service fee, but not fee income or commission, and does not call the biller. |

Identity is the repository's `x-user-id` coursework contract, not production authentication. Money in API and event payloads is represented as decimal strings.

## Event and worker status

The event bus remains configurable: in-process by default, RabbitMQ when selected. The optional Compose `worker` profile runs `src/worker.ts` and hosts the real Notifications consumer with durable queues. It is not enabled by default. A live RabbitMQ check confirmed both the app and worker registered ack-enabled consumers on the named queues. Notification consumers handle `PaymentCompleted`, `PaymentFailed`, and `PaymentRefunded`. Reconciliation publishes settlement events but has no consumer; no reconciliation processing behavior has been invented.

TopUpNet callback delivery is wired to `PaymentService` through the real result port and has duplicate-delivery integration coverage. Unknown-payment retries use the existing process-local timer scheduler; scheduled retries do not survive an application restart. SMS and Push adapters are mock providers, and biller traffic in Compose uses MockBillers; this is a working coursework/demo system, not a production payment deployment.

## Provider and schema status

No unresolved provider token blocks the current `AppModule` graph. Payments, callbacks, retries, reconciliation, wallet/audit, fees, fraud, and notification persistence resolve to module-owned implementations. The `RefundRequest` schema conflict was resolved earlier with an additive migration and the ER/contracts documentation updated; the RefundRequest contract is one request per payment.

Other production-readiness limitations remain: the identity header is not a credentialed authentication mechanism; SMS/Push and biller adapters are mocks; there is no Reconciliation event consumer; and retry schedules are in memory. The deploy workflow depends on a configured self-hosted runner and has not been exercised from GitHub by this local verification.

## Verification

Results from this branch's local verification:

| Command | Result |
| :--- | :--- |
| `npm run lint` | Passed |
| `npm test -- --runInBand` | Passed: 55 suites, 374 tests; 5 suites and 64 tests skipped. |
| `npm run build` | Passed |
| `npm run test:int` | Passed: 5 suites, 15 tests, against the existing isolated `paylink_test_20261218_1738` database. Requires `TEST_DATABASE_URL`; without it, the suite now fails before database access. |
| `npm run test:e2e` | Passed: 1 suite, 1 test, against the isolated test database. |
| `npm run test:cov -- --ci --coverageReporters=text --coverageReporters=json-summary` | Passed with 55 suites and 374 tests; domain line coverage 94.21% (439/466), above the 70% gate. |
| `npm --prefix mock-billers test` | Passed: 4 tests. |
| Compose seed and configuration | `docker compose config --quiet` passed; the documented seed completed successfully twice without resetting the database. |
| RabbitMQ Compose acceptance | Passed: full app, MockBillers, RabbitMQ, and worker started; `/health` returned `{"status":"ok"}`; a live inquiry/payment completed with HTTP 201 and two notifications observed, including after worker recreation. |

The first unconfigured integration run inherited an unrelated `DATABASE_URL` and failed authentication; the `TEST_DATABASE_URL` guard now prevents this unsafe default, and the suite passed against the isolated existing test database. The source branch is local and unpushed. GitHub CI has not run on this branch. See [the demo guide](demo.md) and [hard-case evidence](hard-cases.md) for reproduction steps and named test locations.
