import { FakeBillerGateway, FixedClock } from '../../../shared/testing';
import type { BillerGatewayPort, PaymentResultPort } from '../../../shared';
import type { SchedulerPort } from '../application/scheduler.port';
import { UnknownRetryService } from '../application/unknown-retry.service';
import { QueryStatusCommand } from './query-status.command';

interface ScheduledTask {
  runAtMs: number;
  delayMs: number;
  task: () => Promise<void>;
}

class FakeScheduler implements SchedulerPort {
  readonly scheduled: ScheduledTask[] = [];

  constructor(private readonly clock: FixedClock) {}

  schedule(delayMs: number, task: () => Promise<void>): void {
    this.scheduled.push({
      runAtMs: this.clock.now().getTime() + delayMs,
      delayMs,
      task,
    });
  }

  async runNext(): Promise<boolean> {
    if (this.scheduled.length === 0) {
      return false;
    }
    this.scheduled.sort((a, b) => a.runAtMs - b.runAtMs);
    const next = this.scheduled.shift()!;
    this.clock.set(new Date(next.runAtMs));
    await next.task();
    return true;
  }
}

class InMemoryPaymentResult implements PaymentResultPort {
  readonly calls: Array<Parameters<PaymentResultPort['applyBillerResult']>[0]> =
    [];

  async applyBillerResult(
    input: Parameters<PaymentResultPort['applyBillerResult']>[0],
  ): Promise<'APPLIED' | 'IGNORED_DUPLICATE'> {
    this.calls.push(input);
    return 'APPLIED';
  }
}

describe('QueryStatusCommand and UnknownRetryService', () => {
  it('creates a QueryStatusCommand with billerCode, reference, and attemptNumber', () => {
    const cmd = new QueryStatusCommand('ELECTROCO', 'PL-20261218-00000010', 1);

    expect(cmd.billerCode).toBe('ELECTROCO');
    expect(cmd.reference).toBe('PL-20261218-00000010');
    expect(cmd.attemptNumber).toBe(1);
    expect(cmd.hasNextAttempt()).toBe(true);
    expect(cmd.nextAttempt()?.attemptNumber).toBe(2);
    expect(new QueryStatusCommand('ELECTROCO', 'PL-1', 3).hasNextAttempt()).toBe(false);
    expect(new QueryStatusCommand('ELECTROCO', 'PL-1', 3).nextAttempt()).toBeNull();
  });

  it('schedules retries at 1, 5, and 15 minutes and stops after 3 PENDING attempts', async () => {
    const clock = new FixedClock('2026-12-18T00:00:00.000Z');
    const scheduler = new FakeScheduler(clock);
    const gateway = new FakeBillerGateway({
      statusResults: [
        { outcome: 'PENDING' },
        { outcome: 'NOT_FOUND' },
        { outcome: 'PENDING' },
      ],
    });
    const paymentResult = new InMemoryPaymentResult();
    const service = new UnknownRetryService(gateway, paymentResult, scheduler);

    service.scheduleUnknownRetry('ELECTROCO', 'PL-20261218-00000010');

    expect(scheduler.scheduled).toHaveLength(1);
    expect(scheduler.scheduled[0].delayMs).toBe(60_000);

    await scheduler.runNext();
    expect(clock.now().toISOString()).toBe('2026-12-18T00:01:00.000Z');
    expect(scheduler.scheduled).toHaveLength(1);
    expect(scheduler.scheduled[0].delayMs).toBe(300_000);

    await scheduler.runNext();
    expect(clock.now().toISOString()).toBe('2026-12-18T00:06:00.000Z');
    expect(scheduler.scheduled).toHaveLength(1);
    expect(scheduler.scheduled[0].delayMs).toBe(900_000);

    await scheduler.runNext();
    expect(clock.now().toISOString()).toBe('2026-12-18T00:21:00.000Z');
    expect(scheduler.scheduled).toHaveLength(0);
    expect(gateway.statusCalls).toHaveLength(3);
    expect(paymentResult.calls).toHaveLength(0);
  });

  it('applies CONFIRMED result with source RETRY and cancels further retries', async () => {
    const clock = new FixedClock('2026-12-18T00:00:00.000Z');
    const scheduler = new FakeScheduler(clock);
    const gateway = new FakeBillerGateway({
      statusResults: [{ outcome: 'PENDING' }, { outcome: 'CONFIRMED' }],
    });
    const paymentResult = new InMemoryPaymentResult();
    const service = new UnknownRetryService(gateway, paymentResult, scheduler);

    service.scheduleUnknownRetry('AQUACO', 'PL-20261218-00000011');
    await scheduler.runNext();
    await scheduler.runNext();

    expect(scheduler.scheduled).toHaveLength(0);
    expect(paymentResult.calls).toEqual([
      {
        reference: 'PL-20261218-00000011',
        outcome: 'CONFIRMED',
        source: 'RETRY',
      },
    ]);
  });

  it('keeps scheduling 1, 5, and 15 minute retries when a status query rejects', async () => {
    const clock = new FixedClock('2026-12-18T00:00:00.000Z');
    const scheduler = new FakeScheduler(clock);
    const gateway: BillerGatewayPort = {
      inquiry: async () => {
        throw new Error('unused in retry test');
      },
      pay: async () => {
        throw new Error('unused in retry test');
      },
      queryStatus: async () => {
        throw new Error('biller unavailable');
      },
    };
    const paymentResult = new InMemoryPaymentResult();
    const service = new UnknownRetryService(gateway, paymentResult, scheduler);

    service.scheduleUnknownRetry('AQUACO', 'PL-20261218-00000099');
    expect(scheduler.scheduled[0].delayMs).toBe(60_000);

    await scheduler.runNext();
    expect(scheduler.scheduled[0].delayMs).toBe(300_000);

    await scheduler.runNext();
    expect(scheduler.scheduled[0].delayMs).toBe(900_000);

    await scheduler.runNext();
    expect(scheduler.scheduled).toHaveLength(0);
    expect(paymentResult.calls).toHaveLength(0);
  });

  it('applies REFUSED result with source RETRY and reason', async () => {
    const clock = new FixedClock('2026-12-18T00:00:00.000Z');
    const scheduler = new FakeScheduler(clock);
    const gateway = new FakeBillerGateway({
      statusResults: [{ outcome: 'REFUSED' }],
    });
    const paymentResult = new InMemoryPaymentResult();
    const service = new UnknownRetryService(gateway, paymentResult, scheduler);

    service.scheduleUnknownRetry('TOPUPNET', 'PL-20261218-00000012');
    await scheduler.runNext();

    expect(scheduler.scheduled).toHaveLength(0);
    expect(paymentResult.calls).toEqual([
      {
        reference: 'PL-20261218-00000012',
        outcome: 'REFUSED',
        source: 'RETRY',
        reason: 'Biller reported REFUSED on status retry #1',
      },
    ]);
  });
});
