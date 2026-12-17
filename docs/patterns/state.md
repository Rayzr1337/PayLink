# Pattern: State (owner: Eyad)

Status: Deferred. The Payment Processing module and its State implementation are not part of the database-foundation branch. This note is intentionally marked pending instead of inventing a "before" implementation, an AI prompt, or a critique. It will be completed from the real red/green/refactor commits and AI interaction when Payment Processing is built.

Planned code location: `src/modules/payments/domain` (to be created in the Payment Processing work). Each allowed payment status becomes a State class/object with guards for legal transitions; illegal transitions throw `InvalidTransitionError`, and every accepted transition appends a `PaymentStatusHistory` row with a reason.

## Problem it solves

Payment status transitions are strict and financially significant: only the transitions in the state machine are allowed, `UNKNOWN` must never be auto-refunded, and `COMPLETED` can only reach `REFUNDED` through a support-approved refund. Scattering status checks across services risks illegal transitions and inconsistent history. The State pattern makes each status own its allowed transitions and guards.

## Code before (paste the plain version, committed on its own commit)

Pending implementation in Payment Processing. No code has been written yet.

## AI refactoring prompt (paste exactly)

Pending. The prompt will be recorded after the plain implementation exists and the refactoring session runs.

## AI answer (summary or paste)

Pending.

## Critique: what was wrong, unnecessary, or risky

Pending. This section will record the actual review of the AI answer, including any transition or history mistakes found and fixed.

## Final code (link to the files)

Not yet implemented. Planned files live under `src/modules/payments/domain/`.

## Folders

| Pattern | Folders |
|---|---|
| State | `src/modules/payments/domain` (planned) |
