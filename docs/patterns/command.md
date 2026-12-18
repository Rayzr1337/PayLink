# Pattern: Command (owner: David)

## Problem it solves

When a payment becomes `UNKNOWN`, PayLink must check the biller's status up to three times, 1, 5, and 15 minutes later, then stop and wait for reconciliation. Passing loose `billerCode`, `reference`, and attempt values into delayed callbacks makes it easy to lose the schedule or recompute delays inconsistently. The **Command** pattern encapsulates a status-check request as a `QueryStatusCommand` object that carries the biller code, payment reference, attempt number, and retry delays, and knows how to compute its delay and produce the next command. `UnknownRetryService` executes the command through `BillerGatewayPort` and schedules the next command through `SchedulerPort`; tests use a fake scheduler/fake clock instead of real timers. Commands are independent of Nest/Prisma and can be queued or retried by any scheduler implementation.

## Code before (paste the plain version, committed on its own commit)

Initial green implementation from commit `38bec02` (`src/modules/biller-integration/domain/query-status.command.ts` and `src/modules/biller-integration/application/unknown-retry.service.ts`):

```ts
// src/modules/biller-integration/domain/query-status.command.ts
import { DEFAULT_BUSINESS_RULES } from '../../../shared/config/business-rules';

export class QueryStatusCommand {
  constructor(
    readonly billerCode: string,
    readonly reference: string,
    readonly attemptNumber = 1,
    readonly retryDelaysMinutes: readonly number[] = DEFAULT_BUSINESS_RULES.unknownRetryDelaysMinutes,
  ) {}

  get delayMs(): number {
    const minutes =
      this.retryDelaysMinutes[this.attemptNumber - 1] ??
      this.retryDelaysMinutes[this.retryDelaysMinutes.length - 1] ??
      1;
    return minutes * 60_000;
  }

  nextAttempt(): QueryStatusCommand | null {
    if (this.attemptNumber >= this.retryDelaysMinutes.length) {
      return null;
    }
    return new QueryStatusCommand(
      this.billerCode,
      this.reference,
      this.attemptNumber + 1,
      this.retryDelaysMinutes,
    );
  }
}

// src/modules/biller-integration/application/unknown-retry.service.ts
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  BILLER_GATEWAY_PORT,
  PAYMENT_RESULT_PORT,
  type BillerGatewayPort,
  type PaymentResultPort,
} from '../../../shared';
import { DEFAULT_BUSINESS_RULES } from '../../../shared/config/business-rules';
import { QueryStatusCommand } from '../domain/query-status.command';
import { SCHEDULER_PORT, type SchedulerPort } from './scheduler.port';

@Injectable()
export class UnknownRetryService {
  private readonly logger = new Logger(UnknownRetryService.name);

  constructor(
    @Inject(BILLER_GATEWAY_PORT)
    private readonly billerGateway: BillerGatewayPort,
    @Optional()
    @Inject(PAYMENT_RESULT_PORT)
    private readonly paymentResult: PaymentResultPort | undefined,
    @Inject(SCHEDULER_PORT)
    private readonly scheduler: SchedulerPort,
  ) {}

  scheduleUnknownRetry(
    billerCode: string,
    reference: string,
    retryDelaysMinutes: readonly number[] = DEFAULT_BUSINESS_RULES.unknownRetryDelaysMinutes,
  ): void {
    const initialCommand = new QueryStatusCommand(
      billerCode,
      reference,
      1,
      retryDelaysMinutes,
    );
    this.enqueue(initialCommand);
  }

  private enqueue(command: QueryStatusCommand): void {
    this.scheduler.schedule(command.delayMs, async () => {
      await this.execute(command);
    });
  }

  async execute(command: QueryStatusCommand): Promise<void> {
    const { outcome } = await this.billerGateway.queryStatus({
      billerCode: command.billerCode,
      reference: command.reference,
    });

    if (outcome === 'CONFIRMED') {
      await this.applyResult({
        reference: command.reference,
        outcome: 'CONFIRMED',
        source: 'RETRY',
      });
      return;
    }

    if (outcome === 'REFUSED') {
      await this.applyResult({
        reference: command.reference,
        outcome: 'REFUSED',
        source: 'RETRY',
        reason: `Biller reported REFUSED on status retry #${command.attemptNumber}`,
      });
      return;
    }

    const next = command.nextAttempt();
    if (next) {
      this.enqueue(next);
    }
  }

  private async applyResult(
    input: Parameters<PaymentResultPort['applyBillerResult']>[0],
  ): Promise<void> {
    if (!this.paymentResult) {
      this.logger.warn(
        `PAYMENT_RESULT_PORT not wired yet; skipping applyBillerResult for ${input.reference}`,
      );
      return;
    }
    await this.paymentResult.applyBillerResult(input);
  }
}
```

## AI refactoring prompt (paste exactly)

```text
Role: Senior TypeScript engineer refactoring the unknown-payment retry flow in PayLink.

Context: docs/phase-2-plan.md Parts A and B. QueryStatusCommand in commit 38bec02 computes delayMs with retryDelaysMinutes[attemptNumber - 1] ?? last ?? 1 and nextAttempt only checks attemptNumber >= length. DEFAULT_BUSINESS_RULES.unknownRetryDelaysMinutes is 1, 5, and 15 minutes (60_000, 300_000, 900_000 ms).

Task: Refactor QueryStatusCommand so delay lookup is explicit and safe for out-of-range attempt numbers, add a hasNextAttempt() guard used by nextAttempt(), and add a test confirming attempt 3 has no next attempt.

Constraints: keep the default 1/5/15 minute schedule unchanged; domain code has no Nest or Prisma imports; update the existing failing/red tests first or in the same commit; do not change other modules.

Output: the test diff, the refactored class, and the edge cases you checked.
```

## AI answer (summary or paste)

The refactor replaced raw array indexing with a clamped index (`Math.min(Math.max(0, attemptNumber - 1), Math.max(0, length - 1))`), added `hasNextAttempt()`, and made `nextAttempt()` return `null` via that guard. The test gained assertions for `hasNextAttempt()` being true on attempt 1 and false on attempt 3.

## Critique: what was wrong, unnecessary, or risky

- **Out-of-range attempt numbers silently picked the wrong delay.** In the before code, `attemptNumber = 0` gives index `-1`, so `retryDelaysMinutes[-1]` is `undefined` and the fallback selects the *last* delay (15 minutes) instead of the first. The clamped index returns the 1-minute delay and avoids surprises if a command is reconstructed from bad persisted data.
- **Direct array indexing hid the retry limit.** `nextAttempt()` duplicated the attempt-count rule in a raw comparison; `hasNextAttempt()` gives the retry limit one name and is directly tested.
- **The schedule can silently stop on a biller failure.** In the initial green code, `execute()` awaited `billerGateway.queryStatus()` without catching errors. A timed-out or unreachable status query rejected the scheduled task, and `TimeoutScheduler` only logged it, so no later attempts (5 and 15 minutes) were scheduled. Commit `2df70e8` fixes this: `BillerGatewayService.queryStatus` maps `HttpTimeoutError` to `{ outcome: 'PENDING' }`, and `UnknownRetryService.execute` catches transport errors, logs a warning, and treats the attempt as `PENDING` so the remaining schedule runs and stops after attempt 3. Tests in `query-status.command.spec.ts` and `biller-gateway.service.spec.ts` cover both paths.
- **Retry state is in-memory timers.** `TimeoutScheduler` uses `setTimeout` and is suitable for the local Compose setup; a process restart loses pending retries. That is acceptable because reconciliation is the backstop, but a durable scheduler/queue would be needed for stronger guarantees.
- **Duplicate retries are safe by contract.** The command only calls `PaymentResultPort.applyBillerResult` when the biller confirms/refuses; Payments owns duplicate protection and returns `IGNORED_DUPLICATE` for already-final payments.

## Final code (link to the files)

- `src/modules/biller-integration/domain/query-status.command.ts` (refactor commit `07d160d`, current branch includes later robustness commit)
- `src/modules/biller-integration/domain/query-status.command.spec.ts`
- `src/modules/biller-integration/application/unknown-retry.service.ts`
- `src/modules/biller-integration/application/scheduler.port.ts`
- `src/modules/biller-integration/infrastructure/timeout-scheduler.ts`
- `src/modules/biller-integration/application/biller-gateway.service.ts` (`queryStatus` timeout mapping)

## Folders

| Pattern | Folders |
| :--- | :--- |
| Command | `src/modules/biller-integration/domain/query-status.command.ts`, `src/modules/biller-integration/application/unknown-retry.service.ts`, `src/modules/biller-integration/application/scheduler.port.ts`, `src/modules/biller-integration/infrastructure/timeout-scheduler.ts` |
