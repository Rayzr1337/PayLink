# Pattern: State (owner: Eyad)

Status: Implemented for Payments core (Phase 2 slices 3-4, 2026-12-18).

## Problem it solves

Payment status transitions are strict and financially significant: only the transitions in the state machine are allowed, `UNKNOWN` must never be auto-refunded (`UNKNOWN -> REFUNDED` is illegal), and `COMPLETED` can reach `REFUNDED` only through the documented refund path. Scattering status checks across services risks illegal transitions and inconsistent history. The State pattern gives each status its own allowed transitions and guards.

## Files

- `src/modules/payments/domain/payment-status.ts`: `PaymentStatus` string enum with `INITIATED`, `FUNDS_HELD`, `SENT_TO_BILLER`, `COMPLETED`, `FAILED`, `UNKNOWN`, `REJECTED`, and `REFUNDED`.
- `src/modules/payments/domain/payment-state.ts`: abstract `PaymentState` with `status`, `allowedTransitions`, `isFinal`, `canTransitionTo`, `assertCanTransitionTo`, and `forStatus(status)`, plus one concrete class per status (`InitiatedState`, `FundsHeldState`, `SentToBillerState`, `CompletedState`, `FailedState`, `UnknownState`, `RejectedState`, `RefundedState`).
- `src/modules/payments/domain/payment.ts`: `Payment` entity holding the current status and in-memory history; `transitionTo(next, reason)` validates through the current `PaymentState`, requires a non-empty reason (D-004), appends `{from, to, reason, at}`, and updates the status; exposes `previousStatus`, `history`, `pendingHistory`, `isFinal()`, and `total()`.
- `src/modules/payments/domain/payment.spec.ts`: unit tests for the state machine and entity history behavior.

## How transitions are enforced

- `Payment.transitionTo(next, reason)` trims and rejects an empty reason, then asks `PaymentState.forStatus(currentStatus)` to assert the transition before changing anything.
- `PaymentState.assertCanTransitionTo(next)` throws `InvalidTransitionError` when `next` is not in that state class's `allowedTransitions`; the payment status and history stay unchanged on failure.
- Allowed transitions implemented by the state classes:
  - `INITIATED` -> `FUNDS_HELD`, `REJECTED`
  - `FUNDS_HELD` -> `SENT_TO_BILLER`
  - `SENT_TO_BILLER` -> `COMPLETED`, `FAILED`, `UNKNOWN`
  - `UNKNOWN` -> `COMPLETED`, `FAILED`
  - `FAILED` -> `REFUNDED`
  - `COMPLETED` -> `REFUNDED`
  - `REJECTED` -> none
  - `REFUNDED` -> none
- `PaymentService` calls `transitionTo` before repository compare-and-set `save` and writes an entry to `pendingHistory` until a repository `save` marks history persisted.

## Tests

- `payment.spec.ts` has 8 tests: one state object per status with correct `isFinal`, every legal transition (8 statuses, 11 legal pairs), every illegal transition in the full 8x8 matrix, explicit `UNKNOWN -> REFUNDED` rejection, empty/whitespace reason rejection, history/`previousStatus`/`pendingHistory` tracking and persistence marking, `total()`, and `isFinal()` for `REJECTED`/`REFUNDED`.

## AI refactoring prompt (paste exactly)

TODO for Eyad.

## Critique: what was wrong, unnecessary, or risky

TODO for Eyad.

## Folders

| Pattern | Folders |
|---|---|
| State | `src/modules/payments/domain` |
