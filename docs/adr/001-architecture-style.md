# ADR-001: Architecture Style

Status: Accepted | Date: 2026-12-17 | Deciders: Eyad Ahmed (architecture lead), PayLink team

## Context

PayLink is a bill-payment and wallet backend where money correctness has priority over feature speed. The system needs customer and agent accounts, a ledger-based wallet, biller catalog, payment orchestration, integrations with billers that use different protocols (JSON, XML, callbacks, batch files), fees and commissions, notifications, fraud checks, and reconciliation.

The team work is shared between four developers in one repository, so the style must keep module boundaries understandable while still allowing one database transaction to cover wallet, payment, audit, and fee movements. The Phase 2 plan (Part B1) targets a hexagonal modular monolith in one NestJS application. This foundation branch implements the shared data layer (Prisma schema, migration, seed, and Prisma Nest integration); module folders and ports are the next step and must follow this decision.

## Options considered

### Option A: Hexagonal modular monolith (chosen)

One NestJS application with feature modules. Each module has `domain/` (pure TypeScript, no Nest or Prisma imports), `application/` (services and ports), `infrastructure/` (Prisma repositories and external clients), and `api/` (controllers and DTOs). Modules communicate through ports or domain events, not each other's internals. Notifications and Reconciliation will later also run in a separate worker fed by a message broker.

Trade-offs:

- A single process and PostgreSQL database make local development, Docker Compose, testing with fakes, and atomic money transactions simple.
- Domain logic can be unit-tested without Nest or a database, and biller protocols are hidden behind adapters.
- Module boundaries are enforced by discipline and review rather than by process separation, so shortcuts can creep in.
- A single application instance limits independent scaling of hot modules until the planned worker split and broker are added.
- A broker worker adds operational work in a later phase.

### Option B: Layered monolith

One NestJS application organized by technical layer (`controllers/`, `services/`, `repositories/`), with all feature logic sharing those layers.

Trade-offs:

- Fastest to scaffold and familiar to most developers.
- Services quickly accumulate cross-module dependencies, making fee, wallet, fraud, and payment logic hard to isolate and test.
- Biller-specific protocol details (XML parsing, signing, callbacks) tend to leak into shared services.
- Refactoring later into modules or services is expensive.

### Option C: Microservices per module

Separate deployable services for accounts/wallet, payments, fees, fraud, notifications, and reconciliation, each with its own process.

Trade-offs:

- Independent deployment, scaling, and failure isolation per module.
- Distributed transactions are required for a single payment that holds funds, charges, credits fees and commission, and writes an audit row. This adds complexity where the main risk is money correctness.
- Requires service discovery, networking, multiple deployments, tracing, and more CI/CD work, which is heavy for the current team size and timeline.
- Sharing one database would keep the coupling of the monolith while adding network calls, or splitting databases would require sagas and compensation logic.

## Decision

Adopt **Option A: a hexagonal modular monolith in one NestJS application**, with one shared PostgreSQL database and module-owned tables. Use ports for external dependencies and cross-module calls, and keep domain code free of framework and ORM imports. Plan the future worker process for Notifications and Reconciliation behind the `EventBusPort` boundary so those modules can move without rewriting their domain code.

## Consequences

- Wallet, payment, status history, fee, commission, and audit changes can be committed in one database transaction, which supports the non-negotiable money invariants.
- Each biller is an adapter behind a port, so adding a biller or changing one protocol (for example ElectroCo v2) changes only that integration, its mock, and configuration.
- The team must enforce module ownership: modules may only use their own Prisma models through their repositories, and cross-module reads go through ports.
- Tests use in-memory port fakes for fast unit tests, plus targeted PostgreSQL integration tests for concurrency and constraints.
- Independent scaling is deferred. The planned broker and worker split covers asynchronous notifications and reconciliation first; other modules can be extracted later if load requires it.
- Boilerplate (ports, DTOs, mappers) is accepted in exchange for clearer boundaries.
