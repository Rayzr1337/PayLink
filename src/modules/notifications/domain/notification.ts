export type NotificationChannel = 'SMS' | 'EMAIL' | 'PUSH';

export type NotificationStatus = 'PENDING' | 'SENT' | 'UNDELIVERED';

export interface Notification {
  readonly notificationId: string;
  readonly userId: string;
  readonly paymentId: string;
  readonly channel: NotificationChannel;
  readonly status: NotificationStatus;
  readonly attemptCount: number;
  readonly message: string;
  readonly createdAtUtc: Date;
}

export interface CreateNotificationInput {
  readonly userId: string;
  readonly paymentId: string;
  readonly channel: NotificationChannel;
  readonly message: string;
}

export interface NotificationFilters {
  readonly userId?: string;
  readonly paymentId?: string;
  readonly channel?: NotificationChannel;
  readonly status?: NotificationStatus;
}

export interface NotificationPage {
  readonly items: readonly Notification[];
  readonly total: number;
}

export const MAX_NOTIFICATION_ATTEMPTS = 3;

export function canRetry(attemptCount: number): boolean {
  return attemptCount < MAX_NOTIFICATION_ATTEMPTS;
}

export function nextAttemptCount(attemptCount: number): number {
  return attemptCount + 1;
}
