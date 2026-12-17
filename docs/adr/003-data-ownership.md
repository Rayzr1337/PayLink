# ADR-003: Data Ownership

Status: Accepted | Date: 2026-12-17 | Deciders: Eyad Ahmed (architecture lead), PayLink team

## Context

Money correctness depends on clear table ownership and database constraints. The Phase 1 ER diagram and glossary define 16 entities, and the Phase 2 plan (Part B2) assigns each table to one module while keeping one PostgreSQL database. The foundation branch implements the initial schema, migration, and seed for those entities. There is one named conflict in the Phase 2 plan: it lists `RefundRequest` in the payments table row, while the 16-entity ER diagram and glossary include `Commission` and do not include `RefundRequest`. This schema follows the 16 ER entities; any refund-request table needs an explicit schema/ER/migration change before refund endpoints are built.

## Options considered

### Option A: Shared PostgreSQL schema with module-owned tables (chosen)

One PostgreSQL database and one Prisma schema/migration history. Each module owns its tables and accesses only those tables through its infrastructure repositories; other modules use ports.

| Module | Owned tables |
|---|---|
| accounts-wallet | `User`, `Wallet`, `LedgerEntry` |
| audit | `AuditLog` (wallet operations call `AuditPort` in the same transaction) |
| biller-catalog | `Biller`, `BillerService` |
| fees and commissions | `FeeRule`, `FeeTier`, `LimitConfig`, `Commission` |
| payments | `Payment`, `PaymentStatusHistory` |
| notifications | `Notification` |
| reconciliation | `SettlementRecord`, `ReconciliationReport`, `ReconciliationDifference` |

Trade-offs:

- One local PostgreSQL database is simple to run in Docker Compose, migrate, back up, and inspect.
- Money operations (hold, charge, fee income, commission, refund), `PaymentStatusHistory`, and `AuditLog` can share one transaction, which matches the invariant that audit failure rolls back the money movement.
- Database-level constraints (unique keys, foreign keys with restrictive deletes, and `FeeRule` CHECK constraints) protect invariants regardless of which module writes.
- The shared schema needs discipline: Prisma models are globally visible even though only one module may use each table.
- A schema migration can affect several modules, so changes need coordination and a dated `docs/CONTRACTS.md` entry.
- The single database is a shared availability and contention point; scaling later may require replicas or a module extraction.

### Option B: Database per module

Each module has its own PostgreSQL database and Prisma schema, with data exchanged through ports or events.

Trade-offs:

- Strong isolation: each module can migrate and scale independently, and one schema change cannot break another module's tables.
- A payment that must hold funds, charge, record fee income, credit commission, and write audit rows spans databases, so atomicity requires sagas, compensation, or outbox patterns.
- Cross-module queries (support history, daily totals, reconciliation matching) become API calls or duplicated data.
- Multiple databases add connection configuration, backups, migrations, and local Docker Compose complexity for a four-person project.

### Option C: Shared schema with direct cross-module table access

One database, and any module may read or write any Prisma model directly.

Trade-offs:

- Fewest interfaces and fastest initial coding.
- Destroys ownership: fee or fraud code can update wallet rows or payment statuses, bypassing ledger invariants and status transitions.
- Tests become coupled to the full schema and changes ripple unpredictably across the team.
- Refactoring or extracting a module later is very hard.

## Decision

Adopt **Option A: one shared PostgreSQL database with module-owned tables**, implemented through Prisma. Prisma repositories live inside each module's `infrastructure/` folder; application services call ports, not another module's repositories. Database constraints that protect money and configuration invariants belong in migrations and are not duplicated only in application checks.

The initial migration enforces:

- `User.phone` unique; one `Wallet` per user via `Wallet.userId` unique (the Prisma relation on `User` is optional only because Prisma requires one side of a 1:1 relation to be optional; the database enforces uniqueness and a non-null `userId`).
- `Payment.reference` unique and `(userId, idempotencyKey)` unique.
- At most one `Commission` per payment.
- `LedgerEntry` unique on `(paymentId, type)` so retries cannot double-apply a movement for a payment; nullable `paymentId` still permits multiple wallet-level entries such as `TOP_UP`.
- `FeeRule` must set exactly one of `billerId` or `billerServiceId`, and `endAtUtc` is either null (open-ended) or greater than `startAtUtc`.
- All foreign keys use `ON DELETE RESTRICT`; financial records are not deleted casually, and `LedgerEntry` is insert-only by application design.

Changing an owned table, a shared contract, or a seed contract requires updating `prisma/schema.prisma`, adding a migration, updating `docs/design/er.mmd` and the class diagram when fields change, and adding a dated line to `docs/CONTRACTS.md` before other modules depend on it.

## Consequences

- Cross-module tests can use targeted PostgreSQL integration tests for transactions, locks, uniqueness, and CHECK constraints while unit tests use port fakes.
- Every module must be disciplined about Prisma model usage and can be reviewed by ownership table.
- Transactional consistency for money is straightforward today; if a module is later extracted to its own service, its port becomes the seam and an outbox/saga can be introduced there.
- `RefundRequest` from the Phase 2 plan is intentionally absent from this migration. Payments/Support must not rely on it until a follow-up schema/ER/migration change adds it and records the contract change.
- Single-database availability is a known risk. Docker Compose health checks protect startup ordering, and the planned deployment work covers backups/restarts outside this branch.
