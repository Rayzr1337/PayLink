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

The preserved implementation prompt is [`docs/prompts/slice-3-4-payments-core.md`](../prompts/slice-3-4-payments-core.md). It specifies the eight payment statuses, the allowed transition list, the `UNKNOWN -> REFUNDED` prohibition, the domain entity/history behavior, and the full state-machine test matrix. No separate refactor-only prompt or transcript of the AI's answer was preserved.

## Critique: what was wrong, unnecessary, or risky

Evidence is limited to repository history and the process log; there is no preserved answer transcript to critique. The pre-refactor implementation is present at commit `1d8084b` (`feat: payment state (green)`), and the refactor commit `ac491a8` changes `payment-state.ts` only (68 lines changed). The original pre-State baseline is `008b15c` (database foundation); it contains no `src/modules/payments` files, so there is no earlier payment implementation to compare or characterize.

The final state classes and transition matrix match the preserved prompt and tests. One concrete limitation in the surrounding entity is that `Payment.transitionTo` stamps history with `new Date()` rather than the injected `ClockPort`; this makes history timestamps less deterministic in tests. It was not changed here because it is outside this documentation update and the historical prompt did not require a clock in the domain entity.

## Evidence and code references

- Red test: [`8883ce2`](https://github.com/Rayzr1337/PayLink/commit/8883ce2e49e3d998a28d18260b961afe88c15d43).
- Green implementation: [`1d8084b`](https://github.com/Rayzr1337/PayLink/commit/1d8084b0016e4bb2f7f19519cba951d9d93ce454).
- Refactor: [`ac491a8`](https://github.com/Rayzr1337/PayLink/commit/ac491a83dbad035eb3cfeff3818a7b9a5e1495fa).
- Current code: [`payment-state.ts`](../../src/modules/payments/domain/payment-state.ts), [`payment.ts`](../../src/modules/payments/domain/payment.ts), [`payment.spec.ts`](../../src/modules/payments/domain/payment.spec.ts).
- The process-log entry for the original slices summarizes the implementation and its tests; the exact refactor response itself is not preserved.

## Folders

| Pattern | Folders |
|---|---|
| State | `src/modules/payments/domain` |
