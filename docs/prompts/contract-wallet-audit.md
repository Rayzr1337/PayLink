Role: Senior NestJS/Prisma engineer in the PayLink repo (NestJS 11, Prisma 7 prisma-client generator, CJS output in generated/prisma, Node 24, Jest).

Context: Contract and schema change requested by the Accounts and Wallet owner (Rana). Branch feat/contract-wallet-audit from main. Read prisma/schema.prisma, src/shared (ports, testing fakes), docs/CONTRACTS.md, docs/decisions.md, docs/adr/003-data-ownership.md. You own only schema, ports and fakes here: do not implement the Accounts and Wallet or Audit modules.

Task:
1. Schema: AuditLog gains `details Json?`. LedgerEntry gains `idempotencyKey String?` and `@@unique([walletId, idempotencyKey])` (PostgreSQL allows multiple NULLs, so existing entries are unaffected; keep the existing @@unique([paymentId, type])). Create ONE migration with `npx prisma migrate dev --name audit_details_topup_idempotency` (database via `docker compose up -d db`). If the database is not reachable, STOP and report it; do not hand-write SQL. Update docs/design/er.mmd.
2. Ports in src/shared/ports.ts (additive, plus tokens and exports from index.ts):
   - WalletPort.topUp input gains required `idempotencyKey: string`. Document in the port's tests and CONTRACTS: same key and same amount returns without creating another entry; same key with a different amount throws IdempotencyConflictError.
   - AuditQueryPort { findByEntity({entityType, entityId}): Promise<AuditEntryView[]> } with AuditEntryView {id, actor, action, entityType, entityId, reason, details?, at: string}; token AUDIT_QUERY_PORT.
   - LedgerQueryPort { listEntriesByPayment(paymentId): Promise<LedgerEntryView[]> } with LedgerEntryView {id, walletId, type, availableDelta: string, heldDelta: string, paymentId?, createdAt: string}; token LEDGER_QUERY_PORT.
3. Fakes: update InMemoryWallet.topUp for idempotency and implement LedgerQueryPort; make InMemoryAudit implement AuditQueryPort. Fix every existing caller of topUp so the suite still compiles.
4. Convention (document in CONTRACTS.md, no code): payment-related money movements are audited with entityType 'Payment', entityId = paymentId, details {ledgerEntryId, ledgerType}. Top-ups are audited with entityType 'Wallet', entityId = walletId, details {ledgerEntryId, idempotencyKey}.

Constraints: no comments in code; class-based; Money only; exact names above; additive edits; do not touch Accounts and Wallet module code, CI or unrelated tables; do not commit the untracked agent folders or PDFs.
Commits: TDD for the InMemoryWallet changes (red, green, refactor); one commit each for the schema and the ports. End every commit message with "(AI: opencode)". Do not push.

Logging before the final commit:
- Save this prompt verbatim to docs/prompts/contract-wallet-audit.md.
- docs/prompt-log.md: append one row in the existing 7-column format (<br> for line breaks): today's date, Author Eyad, Stage Code, Tool "opencode (state the model you run as)", Prompt = the Role, Context and Task header lines plus "Full prompt: docs/prompts/contract-wallet-audit.md", Summary of answer, Verdict listing truthfully every mistake you made and corrected, ending "Pending: Eyad's review".
- docs/decisions.md, continuing from the last D-number: top-up idempotency (key plus amount compare, 409 on mismatch); audit linking convention instead of a foreign key; ledger immutability is repository-level only and a database trigger is deferred (known limitation, would break test cleanup); card decline simulation accepted as a mock feature.
- docs/CONTRACTS.md: dated rows for the schema change, the three port changes, and the audit convention. Affected: Accounts and Wallet, Audit, Payments.
- docs/process-log.md: dated entry under Eyad.

Verification: npm run lint, npm test and npm run build pass. Output: files changed, migration name, test count, deviations, open questions. Do not push.
