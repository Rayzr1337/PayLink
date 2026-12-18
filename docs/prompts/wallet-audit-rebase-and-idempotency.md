Role: Senior NestJS/TypeScript engineer in the PayLink repo (NestJS 11, Prisma 7 CJS client in generated/prisma, Node 24, Jest, hexagonal architecture).

Context: Phase 2 Accounts & Wallet and Audit modules. Branch `Accounts-and-Wallet` rebased onto `origin/feat/contract-wallet-audit` (cc6d382). Read `docs/CONTRACTS.md`, `docs/decisions.md`, `docs/adr/003-data-ownership.md`, `src/shared/ports.ts`, `src/modules/accounts-wallet`, `src/modules/audit`, and the existing integration tests. The rebase preserved 14 local commits from Rana's original branch; conflict resolution on `docs/process-log.md` and `docs/prompt-log.md` kept both sides.

Task: implement the wallet/accounts/audit scope against the new schema/ports from `feat/contract-wallet-audit`:

1. Audit details persistence and `AUDIT_QUERY_PORT`:
   - Persist `AuditLog.details Json?` directly (no `what` suffix workaround); entity convention `'Payment'`/`'Wallet'` with details shapes `{ledgerEntryId, ledgerType}` and `{ledgerEntryId, idempotencyKey}`.
   - Implement `AuditQueryService` with `findByEntity` returning `AuditEntryView[]` (ISO timestamps, copied details).
   - `AuditModule` binds/exports `AUDIT_QUERY_PORT` to `AuditQueryService`.

2. Top-up idempotency:
   - `WalletPort.topUp` requires `idempotencyKey: string`.
   - Same wallet/key/amount is a no-op; same key/different amount throws `IdempotencyConflictError` (409).
   - Handle Prisma P2002 on `@@unique([walletId, idempotencyKey])` with one retry that re-runs the transaction.
   - Controllers (`POST /wallet/top-up`, `POST /agents/top-up`) require `Idempotency-Key` header; return 400 if missing.
   - Agent keys are scoped to the target customer wallet.

3. Ledger query port:
   - `PrismaWalletRepository` implements `LedgerQueryPort.listEntriesByPayment`.
   - `AccountsWalletModule` binds/exports `LEDGER_QUERY_PORT` to `WALLET_REPOSITORY`.
   - Views use string money and ISO timestamps, ordered by `createdAt` then `id`.

4. Transactional integrity:
   - Ledger and audit writes in the same transaction via `PrismaTransactionRunner` + `AsyncLocalStorage`; audit failure rolls back money movement.

5. Constraints:
   - Do not edit `prisma/`, `src/shared`, `.github/workflows`, or `package.json` scripts; no new dependencies.
   - No code comments; class-based services/controllers/repositories; `Money` for monetary values; additive edits.
   - Reuse existing `AuthGuard`/`RolesGuard`/`DomainExceptionFilter`; no global guards/filters.
   - `simulateDecline` mock flag remains for card top-up.
   - All commits end with `(AI: opencode)`.

Scope excludes: Notifications module (explicitly removed per user direction), Payments Prisma repository (slice 5), controllers for Payments (slice 6).

Verified: `npm run lint`, `npm test -- --runInBand` (14 unit suites, 116 tests passed), `npm run build`; integration tests require a running PostgreSQL (Docker Compose `db` service on localhost:5432).