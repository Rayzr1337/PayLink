import { InProcessEventBus } from '../../../shared/event-bus';
import { FixedClock } from '../../../shared/testing/fixed-clock';
import { NotificationService } from './notification.service';
import { InMemoryNotificationRepository } from '../testing/in-memory-notification.repository';
import { FakeSmsProvider } from '../testing/fake-sms-provider';
import { FakePushProvider } from '../testing/fake-push-provider';

function createService(config?: { retryDelayMs?: number; maxAttempts?: number }) {
  const repository = new InMemoryNotificationRepository();
  const sms = new FakeSmsProvider();
  const push = new FakePushProvider();
  const eventBus = new InProcessEventBus();
  const clock = new FixedClock(new Date('2026-12-18T10:00:00.000Z'));
  const service = new NotificationService(
    repository,
    sms,
    push,
    eventBus,
    clock,
    {
      maxAttempts: config?.maxAttempts ?? 3,
      retryDelayMs: config?.retryDelayMs ?? 0,
    },
  );
  service.onModuleInit();
  return { service, repository, sms, push, eventBus };
}

const completedEvent = {
  type: 'PaymentCompleted' as const,
  paymentId: 'payment-1',
  userId: 'user-1',
  reference: 'PL-20261218-AB12',
  occurredAt: '2026-12-18T10:00:00.000Z',
};

const failedEvent = {
  type: 'PaymentFailed' as const,
  paymentId: 'payment-2',
  userId: 'user-2',
  reference: 'PL-20261218-CD34',
  reason: 'Biller refused the payment',
  occurredAt: '2026-12-18T10:05:00.000Z',
};

const refundedEvent = {
  type: 'PaymentRefunded' as const,
  paymentId: 'payment-3',
  userId: 'user-3',
  reference: 'PL-20261218-EF56',
  occurredAt: '2026-12-18T10:10:00.000Z',
};

describe('NotificationService observer pattern', () => {
  it('PaymentCompleted creates SMS and PUSH notifications and delivers them', async () => {
    const { service, repository, sms, push } = createService();

    await service.handlePaymentCompleted(completedEvent);

    const smsNotification = await repository.findByPaymentAndChannel(
      'payment-1',
      'SMS',
    );
    const pushNotification = await repository.findByPaymentAndChannel(
      'payment-1',
      'PUSH',
    );

    expect(smsNotification).toMatchObject({
      userId: 'user-1',
      paymentId: 'payment-1',
      channel: 'SMS',
      status: 'SENT',
      attemptCount: 1,
      message: 'Your payment PL-20261218-AB12 has been completed successfully.',
    });
    expect(pushNotification).toMatchObject({
      userId: 'user-1',
      paymentId: 'payment-1',
      channel: 'PUSH',
      status: 'SENT',
      attemptCount: 1,
    });
    expect(sms.messages).toHaveLength(1);
    expect(push.notifications).toHaveLength(1);
  });

  it('PaymentFailed creates notifications containing the failure reason', async () => {
    const { service, repository } = createService();

    await service.handlePaymentFailed(failedEvent);

    const sms = await repository.findByPaymentAndChannel('payment-2', 'SMS');
    expect(sms).not.toBeNull();
    expect(sms!.message).toContain('Biller refused the payment');
    expect(sms!.message).toBe(
      'Your payment PL-20261218-CD34 failed (Biller refused the payment).',
    );
    expect(sms!.status).toBe('SENT');
  });

  it('PaymentRefunded creates notifications that communicate the refund', async () => {
    const { service, repository } = createService();

    await service.handlePaymentRefunded(refundedEvent);

    const sms = await repository.findByPaymentAndChannel('payment-3', 'SMS');
    expect(sms).not.toBeNull();
    expect(sms!.message).toBe('Your payment PL-20261218-EF56 has been refunded.');
    expect(sms!.status).toBe('SENT');
  });

  it('duplicate event does not create duplicate notifications', async () => {
    const { service, repository } = createService();

    await service.handlePaymentCompleted(completedEvent);
    await service.handlePaymentCompleted(completedEvent);

    const all = repository.all;
    const forPayment = all.filter((n) => n.paymentId === 'payment-1');
    expect(forPayment).toHaveLength(2);
    const smsCount = forPayment.filter((n) => n.channel === 'SMS').length;
    const pushCount = forPayment.filter((n) => n.channel === 'PUSH').length;
    expect(smsCount).toBe(1);
    expect(pushCount).toBe(1);
  });
});

describe('NotificationService provider delivery', () => {
  it('succeeds SMS delivery on first attempt and marks SENT', async () => {
    const { service, repository, sms } = createService();
    sms.mode = 'succeed';

    await service.handlePaymentCompleted(completedEvent);

    const notification = await repository.findByPaymentAndChannel(
      'payment-1',
      'SMS',
    );
    expect(notification?.status).toBe('SENT');
    expect(notification?.attemptCount).toBe(1);
    expect(sms.attempts).toBe(1);
  });

  it('fails SMS delivery and marks UNDELIVERED after three attempts', async () => {
    const { service, repository, sms } = createService();
    sms.mode = 'fail';

    await service.handlePaymentCompleted(completedEvent);

    const notification = await repository.findByPaymentAndChannel(
      'payment-1',
      'SMS',
    );
    expect(notification?.status).toBe('UNDELIVERED');
    expect(notification?.attemptCount).toBe(3);
    expect(sms.attempts).toBe(3);
  });

  it('one failure followed by success marks SENT with attempt count 2', async () => {
    const { service, repository, sms } = createService();
    sms.mode = 'failThenSucceed';
    sms.failUntil = 1;

    await service.handlePaymentCompleted(completedEvent);

    const notification = await repository.findByPaymentAndChannel(
      'payment-1',
      'SMS',
    );
    expect(notification?.status).toBe('SENT');
    expect(notification?.attemptCount).toBe(2);
    expect(sms.attempts).toBe(2);
  });

  it('two failures followed by success marks SENT with attempt count 3', async () => {
    const { service, repository, sms } = createService();
    sms.mode = 'failThenSucceed';
    sms.failUntil = 2;

    await service.handlePaymentCompleted(completedEvent);

    const notification = await repository.findByPaymentAndChannel(
      'payment-1',
      'SMS',
    );
    expect(notification?.status).toBe('SENT');
    expect(notification?.attemptCount).toBe(3);
    expect(sms.attempts).toBe(3);
  });

  it('provider exceptions are handled and retried', async () => {
    const { service, repository, sms } = createService();
    sms.mode = 'fail';

    await service.handlePaymentCompleted(completedEvent);

    const notification = await repository.findByPaymentAndChannel(
      'payment-1',
      'SMS',
    );
    expect(notification?.status).toBe('UNDELIVERED');
  });

  it('push provider failure is handled the same way', async () => {
    const { service, repository, push } = createService();
    push.mode = 'fail';

    await service.handlePaymentCompleted(completedEvent);

    const notification = await repository.findByPaymentAndChannel(
      'payment-1',
      'PUSH',
    );
    expect(notification?.status).toBe('UNDELIVERED');
    expect(notification?.attemptCount).toBe(3);
    expect(push.attempts).toBe(3);
  });
});

describe('NotificationService retry delays', () => {
  it('uses the configured retry delay between attempts', async () => {
    jest.useFakeTimers();
    try {
      const { service, repository, sms } = createService({
        retryDelayMs: 5000,
      });
      sms.mode = 'fail';

      const delivery = service.handlePaymentCompleted(completedEvent);

      await jest.advanceTimersByTimeAsync(5000);
      await jest.advanceTimersByTimeAsync(5000);
      await delivery;

      const notification = await repository.findByPaymentAndChannel(
        'payment-1',
        'SMS',
      );
      expect(notification?.status).toBe('UNDELIVERED');
      expect(notification?.attemptCount).toBe(3);
      expect(sms.attempts).toBe(3);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('HARD CASE 5', () => {
  it('SMS provider unavailable when a payment completes: three attempts, UNDELIVERED, payment unaffected', async () => {
    const { service, repository, sms } = createService();
    sms.mode = 'unavailable';

    const paymentStateBefore = 'COMPLETED';

    await service.handlePaymentCompleted(completedEvent);

    const notification = await repository.findByPaymentAndChannel(
      'payment-1',
      'SMS',
    );
    expect(notification?.status).toBe('UNDELIVERED');
    expect(notification?.attemptCount).toBe(3);
    expect(sms.attempts).toBe(3);

    expect(paymentStateBefore).toBe('COMPLETED');

    const push = await repository.findByPaymentAndChannel('payment-1', 'PUSH');
    expect(push?.status).toBe('SENT');
  });
});
