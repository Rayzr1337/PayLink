# ADR-002: Module Communication

Status: Accepted | Date: 2026-12-17 | Deciders: Eyad Ahmed (architecture lead), PayLink team

## Context

The payment flow mixes two kinds of communication:

1. Synchronous calls that must finish inside the payment transaction or before the next step: check catalog service, calculate fee and limits, run fraud rules, hold funds, charge, credit fee income and commission, release holds, refund, and write audit and status history rows.
2. Asynchronous reactions that must not change the payment result: sending SMS/push/email notifications, and processing settlement files during reconciliation.

The Phase 2 plan (Part B4 and B7) defines ports in `src/shared/ports`, an `EventBusPort`, and domain events (`PaymentCompleted`, `PaymentFailed`, `PaymentRefunded`, `SettlementFileReceived`). This foundation branch has not implemented the ports or buses yet; this ADR fixes the communication approach those modules must follow.

## Options considered

### Option A: Direct in-process ports only

Every module calls another module through a TypeScript interface (for example `FeePort`, `WalletPort`, `AuditPort`). No events.

Trade-offs:

- Simple, type-safe, immediate errors, and easy to include in one database transaction.
- Payment latency includes notification work, so an SMS outage or retry delay can slow or fail payments unless every caller handles it carefully.
- Notifications and Reconciliation cannot be moved to a separate worker without changing callers.
- Modules become coupled in time: a slow or unavailable downstream module blocks the caller.

### Option B: In-process events only

All cross-module communication uses Nest's in-process event emitter behind `EventBusPort`.

Trade-offs:

- Strong decoupling; Notifications can subscribe without Payments knowing it exists.
- Very easy to test with fakes and no extra infrastructure.
- Events are lost if the process crashes before consumers finish; there is no durable queue or retry across restarts.
- Only works inside one process, so it cannot feed a separate worker container.

### Option C: Message broker for all communication

All module communication goes through RabbitMQ (or another broker), including synchronous queries such as wallet balance, fee calculation, and holds.

Trade-offs:

- Durable delivery, independent scaling, and isolation between modules.
- Adds broker operations and local-development complexity.
- Synchronous money operations become request/reply over a network with timeouts, correlation, and partial-failure handling, which immediately complicates the atomic payment and ledger invariants.
- More moving parts in Docker Compose and CI than the team needs for synchronous queries.

## Decision

Use a **hybrid approach with direct ports for synchronous, transactional operations and events for asynchronous reactions**, hiding event delivery behind `EventBusPort`:

- Synchronous ports: `WalletPort`, `CatalogPort`, `FeePort`, `FraudPort`, `PaymentQueryPort`, `BillerGatewayPort`, `PaymentResultPort`, and `AuditPort`.
- Asynchronous events: publish `PaymentCompleted`, `PaymentFailed`, `PaymentRefunded`, and `SettlementFileReceived` only after the related state change is committed.
- Implement `InProcessEventBus` first so all modules develop and test against `EventBusPort` without a broker.
- Then add `BrokerEventBus` on RabbitMQ as a Docker Compose service and a separate `src/worker.ts` container hosting the Notifications and Reconciliation consumers. Selection is by configuration; module code does not change.
- Consumers must be idempotent because a broker can deliver an event more than once, and a notification failure must never change payment state.
- Callback and retry idempotency remains in Payment Processing (`PaymentResultPort`), not in the transport.

## Consequences

- Money operations keep immediate results and one database transaction; notification failures cannot roll back or block a completed payment.
- In the `InProcessEventBus` phase, notifications are best-effort if the process dies after commit. The broker phase removes that durability gap; until then, notification rows are created by consumers and the limitation is accepted for local development.
- Adding the broker requires configuration, a worker Dockerfile/process, and duplicate-delivery tests. Because modules already depend on `EventBusPort`, the change is contained in shared infrastructure and the worker entrypoint.
- Synchronous cross-module calls still create runtime coupling, so ports must have fakes in `src/shared/testing` and timeouts/error mapping at external boundaries.
- Event payloads carry IDs and amounts/reasons needed by consumers; schema or event changes must be recorded in `docs/CONTRACTS.md` before another module relies on them.
