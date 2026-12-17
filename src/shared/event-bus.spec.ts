import type { PaymentCompleted, SettlementFileReceived } from './events';
import { InProcessEventBus } from './event-bus';

function paymentCompletedEvent(): PaymentCompleted {
  return {
    type: 'PaymentCompleted',
    paymentId: 'payment-1',
    reference: 'PL-20261218-00000001',
    userId: 'user-1',
    billAmount: '100.00',
    fee: '2.50',
    channel: 'APP',
    occurredAt: '2026-12-18T10:00:00.000Z',
  };
}

describe('InProcessEventBus', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('resolves when an event has no subscribers', async () => {
    const bus = new InProcessEventBus();

    await expect(bus.publish(paymentCompletedEvent())).resolves.toBeUndefined();
  });

  it('delivers an event to multiple subscribers in subscription order', async () => {
    const bus = new InProcessEventBus();
    const received: PaymentCompleted[] = [];
    const calls: string[] = [];

    bus.subscribe<PaymentCompleted>('PaymentCompleted', async (event) => {
      await Promise.resolve();
      calls.push('first');
      received.push(event);
    });
    bus.subscribe<PaymentCompleted>('PaymentCompleted', async (event) => {
      calls.push('second');
      received.push(event);
    });

    const event = paymentCompletedEvent();
    await bus.publish(event);

    expect(calls).toEqual(['first', 'second']);
    expect(received).toEqual([event, event]);
    expect(received[0]).toBe(event);
  });

  it('only delivers events to subscribers of the matching type', async () => {
    const bus = new InProcessEventBus();
    const completedHandler = jest.fn(async () => undefined);

    bus.subscribe<PaymentCompleted>('PaymentCompleted', completedHandler);

    const settlementEvent: SettlementFileReceived = {
      type: 'SettlementFileReceived',
      settlementId: 'settlement-1',
      billerCode: 'ELECTROCO',
      date: '2026-12-18',
      occurredAt: '2026-12-18T11:00:00.000Z',
    };

    await bus.publish(settlementEvent);

    expect(completedHandler).not.toHaveBeenCalled();
  });

  it('isolates a failing handler, logs the error, and runs the others', async () => {
    const bus = new InProcessEventBus();
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const secondHandler = jest.fn(async () => undefined);

    bus.subscribe<PaymentCompleted>('PaymentCompleted', async () => {
      throw new Error('handler failed');
    });
    bus.subscribe<PaymentCompleted>('PaymentCompleted', secondHandler);

    await expect(bus.publish(paymentCompletedEvent())).resolves.toBeUndefined();

    expect(secondHandler).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalled();
  });
});
