import type {
  Notification,
  NotificationChannel,
  NotificationPage,
} from '../domain/notification';
import type {
  NotificationRepository,
} from '../application/notification-repository.port';

export class InMemoryNotificationRepository implements NotificationRepository {
  private readonly notifications: Notification[] = [];

  async create(input: {
    userId: string;
    paymentId: string;
    channel: NotificationChannel;
    message: string;
  }): Promise<Notification> {
    const notification: Notification = {
      notificationId: `notification-${this.notifications.length + 1}`,
      userId: input.userId,
      paymentId: input.paymentId,
      channel: input.channel,
      status: 'PENDING',
      attemptCount: 0,
      message: input.message,
      createdAtUtc: new Date(),
    };
    this.notifications.push(notification);
    return { ...notification };
  }

  async findById(notificationId: string): Promise<Notification | null> {
    const found = this.notifications.find((n) => n.notificationId === notificationId);
    return found ? { ...found } : null;
  }

  async findByPaymentAndChannel(
    paymentId: string,
    channel: NotificationChannel,
  ): Promise<Notification | null> {
    const found = this.notifications.find(
      (n) => n.paymentId === paymentId && n.channel === channel,
    );
    return found ? { ...found } : null;
  }

  async findByUserId(
    userId: string,
    options: { page: number; pageSize: number },
  ): Promise<NotificationPage> {
    const matching = this.notifications
      .filter((n) => n.userId === userId)
      .sort(
        (a, b) =>
          b.createdAtUtc.getTime() - a.createdAtUtc.getTime() ||
          b.notificationId.localeCompare(a.notificationId),
      );
    const skip = (options.page - 1) * options.pageSize;
    const items = matching.slice(skip, skip + options.pageSize).map((n) => ({ ...n }));
    return { items, total: matching.length };
  }

  async markSent(notificationId: string, attemptCount: number): Promise<void> {
    const index = this.notifications.findIndex((n) => n.notificationId === notificationId);
    if (index === -1) {
      return;
    }
    this.notifications[index] = {
      ...this.notifications[index],
      status: 'SENT',
      attemptCount,
    };
  }

  async incrementAttempt(notificationId: string): Promise<Notification | null> {
    const index = this.notifications.findIndex(
      (n) => n.notificationId === notificationId && n.status === 'PENDING' && n.attemptCount < 3,
    );
    if (index === -1) {
      return null;
    }
    this.notifications[index] = {
      ...this.notifications[index],
      attemptCount: this.notifications[index].attemptCount + 1,
    };
    return { ...this.notifications[index] };
  }

  async markUndelivered(notificationId: string): Promise<void> {
    const index = this.notifications.findIndex((n) => n.notificationId === notificationId);
    if (index === -1) {
      return;
    }
    this.notifications[index] = {
      ...this.notifications[index],
      status: 'UNDELIVERED',
    };
  }

  get all(): readonly Notification[] {
    return this.notifications.map((n) => ({ ...n }));
  }
}
