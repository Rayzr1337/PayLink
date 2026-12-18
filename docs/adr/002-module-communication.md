# ADR-002: Module Communication

Status: Accepted | Date: 2026-12-17 | Deciders: Eyad Ahmed (architecture lead), PayLink team

## Context

The payment flow mixes synchronous cross-module calls with asynchronous reactions. Catalog, fees, fraud, wallet, commission, payment lookup, biller gateway, and audit operations use ports; notifications subscribe to payment events. Reconciliation currently processes settlement uploads through its API and publishes `SettlementFileReceived`, but the repository has no consumer for that event.

The shared contracts include `EventBusPort` and the domain events `PaymentCompleted`, `PaymentFailed`, `PaymentRefunded`, and `SettlementFileReceived`. Both in-process and RabbitMQ event buses are implemented. The app can select the driver by configuration, and an optional worker process hosts the existing Notifications subscriber.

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

Use a **hybrid approach with direct ports for synchronous operations and events for asynchronous reactions**, hiding event delivery behind `EventBusPort`:

- Keep synchronous module calls behind ports, including `WalletPort`, `CatalogPort`, `FeePort`, `FraudPort`, `PaymentQueryPort`, `BillerGatewayPort`, `PaymentResultPort`, and `AuditPort`. Payment status/history, wallet ledger movements, and audit writes use the shared database transaction where supported; biller network calls stay outside it.
- Publish payment and settlement events after their related database changes commit. Event amounts remain decimal strings.
- Keep `InProcessEventBus` as the default for local/test runs. `EVENT_BUS_DRIVER=rabbitmq` selects the RabbitMQ adapter; Compose provides the broker and an optional `worker` profile.
- RabbitMQ uses a durable topic exchange, persistent publisher-confirmed messages, stable named durable queues, manual acknowledgements after handler success, bounded redelivery, and dead-letter queues. Consumers must be idempotent because delivery is at least once.
- The worker currently hosts the real Notifications subscriber only. Reconciliation is imported by the app and publishes `SettlementFileReceived`, but no consumer is implemented because the module has no event-consumer contract. Do not add a placeholder consumer or claim settlement-event processing.
- Callback and retry idempotency remains in Payment Processing (`PaymentResultPort`), not in the transport.

## Consequences

- Notification handlers cannot change a committed payment result. The in-process bus is best-effort across process crashes; RabbitMQ provides durable delivery after the broker accepts the message.
- There is no transactional outbox. A process crash after a database commit but before event publication can still lose the event, even in RabbitMQ mode. Publisher confirms do not close this database-commit/publish gap.
- The optional worker requires RabbitMQ mode and runs only the Notifications subscriber. Settlement-event handling remains unimplemented; Reconciliation's API flow is separate and must not be described as a broker consumer.
- Synchronous cross-module calls still create runtime coupling, so ports need test fakes and external boundaries need timeouts/error mapping.
- Event payloads carry IDs and amounts/reasons needed by consumers; schema or event changes must be recorded in `docs/CONTRACTS.md` before another module relies on them.
