# Architecture Analysis

Status: target architecture for Phase 2, with the database foundation implemented on `feat/foundation-schema`. Covers the choices in ADR-001/002/003.

## Performance

The synchronous payment path runs in one NestJS process with PostgreSQL: validate idempotency, calculate fee, check limits/fraud, hold funds (ledger inserts), call the biller, then record the result. Staying in-process avoids network hops and lets one transaction cover ledger rows, payment status history, and audit rows. The main database costs are the wallet row lock during hold/charge/refund (serializing operations per wallet), indexed lookups (`User.phone`, `Payment.reference`, `(userId, idempotencyKey)`, `LedgerEntry(paymentId, type)`, ledger `(walletId, createdAtUtc)`), and insert-only ledger growth; history queries should be paginated.

External biller calls dominate latency. Each adapter uses its own HTTP client with a 10-second timeout, so one slow biller does not block others; a timeout moves the payment to `UNKNOWN` with funds held. Notifications are published after commit through `EventBusPort` and cannot slow or fail a payment; moving them to the RabbitMQ worker takes them off the request path completely. Catalog/fee/limit reads are small configuration tables and can be read per payment initially; short-lived caching can later be added behind ports without changing domain code. Connection pooling and transaction duration need monitoring because long transactions holding wallet locks reduce throughput.

## Availability

Locally, Docker Compose runs one PostgreSQL service with a health check, and the app waits for `db` to be healthy. That gives startup ordering, not high availability: the database and app are single points of failure. The money design limits partial failures rather than assuming none:

- Biller timeouts become `UNKNOWN`; funds stay held and are resolved by retries or reconciliation, not automatic refund.
- Refused/failed payments release the hold through `FAILED` → `REFUNDED`, with every transition in `PaymentStatusHistory`.
- Unique constraints on idempotency, reference, commission, and ledger movements make retries safe.
- Insert-only ledger entries with derived balances avoid stale stored balances.
- Foreign keys use `RESTRICT`, preventing casual deletion of financial history.

In-process events are lost if the process crashes between commit and consumption, so early notifications are best-effort. Adding the RabbitMQ broker and worker closes that durability gap and isolates notification/reconciliation failures from payments, while duplicate deliveries must still be idempotent. The broker adds another dependency needing health checks. Production would need database backups, restart policies, and multiple app instances behind a load balancer; those are deployment concerns outside this branch.

## Modifiability

Hexagonal modules and ports keep changes local. A new biller adds a mock, adapter, and configuration without touching payment logic; the ElectroCo v2 change request should touch only that integration folder, mock, and config. Fee strategies (fixed, percentage, tiered, promotion) read `FeeRule`/`FeeTier` instead of hardcoded values, fraud rules form an extensible chain, and `EventBusPort` lets subscribers move from in-process events to RabbitMQ without rewrites. Module-owned tables prevent cross-module data access, and `docs/CONTRACTS.md` makes schema/port/event changes visible.

The cost is discipline and boilerplate: cross-module calls need ports and fakes, Prisma models are globally generated so ownership relies on review, and shared migrations must be coordinated. The generated Prisma 7 client is CommonJS and gitignored, so every environment must run `npx prisma generate` after install. Schema changes require migration and diagram updates together; the missing `RefundRequest` entity from the Phase 2 plan illustrates a contract change that must follow that process.
