import type {
  Notification,
  NotificationPage,
} from '../domain/notification';

export interface NotificationRepository {
  create(input: {
    userId: string;
    paymentId: string;
    channel: 'SMS' | 'EMAIL' | 'PUSH';
    message: string;
  }): Promise<Notification>;

  findById(notificationId: string): Promise<Notification | null>;

  findByPaymentAndChannel(
    paymentId: string,
    channel: 'SMS' | 'EMAIL' | 'PUSH',
  ): Promise<Notification | null>;

  findByUserId(
    userId: string,
    options: { page: number; pageSize: number },
  ): Promise<NotificationPage>;

  markSent(notificationId: string, attemptCount: number): Promise<void>;

  incrementAttempt(notificationId: string): Promise<Notification | null>;

  markUndelivered(notificationId: string): Promise<void>;
}

export const NOTIFICATION_REPOSITORY = Symbol('NOTIFICATION_REPOSITORY');
