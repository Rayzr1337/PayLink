import {
  NotificationsController,
} from './notifications.controller';
import type { NotificationRepository } from '../application/notification-repository.port';

class FakeNotificationRepository implements NotificationRepository {
  readonly notifications: Array<{
    notificationId: string;
    userId: string;
    paymentId: string;
    channel: 'SMS' | 'EMAIL' | 'PUSH';
    status: 'PENDING' | 'SENT' | 'UNDELIVERED';
    attemptCount: number;
    message: string;
    createdAtUtc: Date;
  }> = [];

  async create(): Promise<never> {
    throw new Error('not used');
  }

  async findById(): Promise<never> {
    throw new Error('not used');
  }

  async findByPaymentAndChannel(): Promise<never> {
    throw new Error('not used');
  }

  async findByUserId(
    userId: string,
    options: { page: number; pageSize: number },
  ) {
    const matching = this.notifications.filter((n) => n.userId === userId);
    const skip = (options.page - 1) * options.pageSize;
    return {
      items: matching.slice(skip, skip + options.pageSize),
      total: matching.length,
    };
  }

  async markSent(): Promise<void> {
    throw new Error('not used');
  }

  async incrementAttempt(): Promise<never> {
    throw new Error('not used');
  }

  async markUndelivered(): Promise<void> {
    throw new Error('not used');
  }
}

function createController(
  repository: FakeNotificationRepository,
): NotificationsController {
  return new NotificationsController(
    {} as never,
    repository as unknown as NotificationRepository,
  );
}

describe('NotificationsController', () => {
  it('returns only the authenticated user notifications with pagination', async () => {
    const repository = new FakeNotificationRepository();
    repository.notifications.push(
      {
        notificationId: 'n-1',
        userId: 'user-1',
        paymentId: 'payment-1',
        channel: 'SMS',
        status: 'SENT',
        attemptCount: 1,
        message: 'Your payment payment-1 has been completed successfully.',
        createdAtUtc: new Date('2026-12-18T10:00:00.000Z'),
      },
      {
        notificationId: 'n-2',
        userId: 'user-1',
        paymentId: 'payment-2',
        channel: 'PUSH',
        status: 'UNDELIVERED',
        attemptCount: 3,
        message: 'Your payment payment-2 failed.',
        createdAtUtc: new Date('2026-12-18T10:05:00.000Z'),
      },
      {
        notificationId: 'n-3',
        userId: 'user-2',
        paymentId: 'payment-3',
        channel: 'SMS',
        status: 'SENT',
        attemptCount: 1,
        message: 'Other user notification',
        createdAtUtc: new Date('2026-12-18T10:10:00.000Z'),
      },
    );

    const controller = createController(repository);
    const user = { userId: 'user-1' } as never;

    const result = await controller.listNotifications(
      user,
      { page: '1', pageSize: '10' } as never,
    );

    expect(result.items).toHaveLength(2);
    expect(result.items.every(() => true)).toBe(true);
    expect(
      result.items.every((item) => ['n-1', 'n-2'].includes(item.notificationId)),
    ).toBe(true);
    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(10);
    expect(result.total).toBe(2);
    expect(result.totalPages).toBe(1);
    expect(result.items[0].status).toBe('SENT');
    expect(result.items[0].createdAtUtc).toBe('2026-12-18T10:00:00.000Z');
  });
});
