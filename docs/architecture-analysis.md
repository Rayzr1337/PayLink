# Architecture Analysis

Status: current Phase 2 implementation on `feat/payments-finalizing`. This analysis describes the implemented system and known gaps; see [ADR-001](adr/001-architecture-style.md), [ADR-002](adr/002-module-communication.md), and [ADR-003](adr/003-data-ownership.md) for the architecture decisions and alternatives.

## Performance

The payment API runs as a NestJS modular monolith backed by PostgreSQL. Cross-module operations use in-process ports. Database writes for payment status/history, wallet ledger movements, and their audit records share a transaction where supported. The biller HTTP call is deliberately outside that transaction: holding a database transaction open across a network request would increase lock duration and make payment availability depend on a remote service. Wallet row locks serialize concurrent money movements for one wallet; indexes and ledger growth are additional database considerations, and history endpoints may need pagination as data grows.

Biller adapters use isolated HTTP clients with the configured 10-second timeout. A slow biller can therefore time out without sharing its client with another adapter; a timeout leaves the payment `UNKNOWN` with its funds held. Notifications are emitted after the payment transaction commits. With the default in-process bus, handlers run sequentially and errors are logged and isolated, but a slow handler can still delay the publishing request. With RabbitMQ, publishing waits for broker confirmation; the optional Notifications worker handles delivery outside the API process. Catalog, fee, and limit data are small configuration reads; caching could be added behind their ports if measurement justifies it.

The brief's target of 100 payments per second for one minute has not been demonstrated by a load test. The recorded domain line coverage is 94.21%, but coverage is not a throughput measurement. Connection-pool sizing, transaction duration, and wallet-lock contention should be measured under representative load before making performance claims.

## Availability

Docker Compose health checks provide startup ordering, not high availability: the local deployment has a single PostgreSQL service and application stack. The current design addresses several operation failures explicitly:

- Biller timeouts produce `UNKNOWN`; funds remain held until a retry, callback, or reconciliation result resolves the payment.
- Biller refusals release the hold through the permitted failure path; approved refunds of completed payments are handled separately and do not call the biller.
- Database transactions and unique constraints protect supported payment, ledger, and audit updates from partial writes and duplicate money movements.
- Wallet balances are derived from insert-only ledger entries; restrictive foreign keys help preserve financial history.

The event bus is configurable. The in-process bus isolates handler errors but is not durable across process failure. RabbitMQ mode uses persistent messages, publisher confirms, named durable queues, acknowledgements after successful handling, bounded redelivery, and dead-letter queues. This makes delivery durable after RabbitMQ accepts a message; it does **not** make database commits and event publication atomic. There is no transactional outbox, so a process failure after a database commit and before publish can lose an event. Conversely, redelivery can happen, so consumers must be idempotent.

The optional Compose worker hosts the Notifications consumer only. Reconciliation processes settlement uploads through its API and publishes `SettlementFileReceived`, but has no consumer for that event. Thus the current worker does not provide broker-driven Reconciliation processing, and that part of the planned architecture evolution remains incomplete. SMS and push adapters are mock implementations; the system is intended for coursework and local demonstration, not production payment processing. A production deployment would additionally need operational monitoring, backups, restart/failover plans, and durable retry scheduling; the current unknown-payment scheduler uses process-local timers.

## Modifiability

The hexagonal modular monolith keeps domain logic and module-owned persistence behind ports. The Adapter and Factory design isolates biller protocols; the ElectroCo v2 change keeps piaster conversion, field mapping, and request signing at the ElectroCo integration boundary. Fee strategies encapsulate fixed, percentage, tiered, and promotion calculations, while the Fraud module composes its checks as a chain. Payment states enforce legal transitions, and notifications observe payment events. These boundaries let most changes stay within the owning module and its explicit contracts.

The shared PostgreSQL schema enables local transactions across Payments, Wallet, and Audit, but Prisma models are globally visible, so module ownership still relies on code boundaries and review. Schema changes require coordinated migrations and documentation; `RefundRequest` is now an implemented Payments-owned entity, added with an additive migration and reflected in the ER diagram and contracts. It is not a missing or deferred schema change.

The trade-offs are interface and mapping boilerplate, coordination for shared-schema changes, and runtime coupling through synchronous ports. The generated Prisma 7 client is CommonJS and gitignored, so each environment must run `npx prisma generate` after installing dependencies. For stronger event reliability, a transactional outbox would be needed; for broker-driven reconciliation, its owner must define and implement a consumer contract. Neither capability is present today.
