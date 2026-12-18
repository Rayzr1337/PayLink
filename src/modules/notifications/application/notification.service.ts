import {
  Inject,
  Optional,
} from '@nestjs/common';
import type {
  ClockPort,
} from '../../../shared/clock';
import type {
  DomainEvent,
} from '../../../shared/events';
import type {
  EventBusPort,
} from '../../../shared/event-bus';
import {
  CLOCK_PORT,
  EVENT_BUS_PORT,
} from '../../../shared/ports';
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepository,
} from './notification-repository.port';
import {
  SMS_PROVIDER_PORT,
  PUSH_PROVIDER_PORT,
  type SmsProviderPort,
  type PushProviderPort,
} from '../domain/provider-ports';
import {
  MAX_NOTIFICATION_ATTEMPTS,
  canRetry,
  nextAttemptCount,
  type Notification,
  type NotificationChannel,
} from '../domain/notification';
import {
  paymentCompletedMessage,
  paymentFailedMessage,
  paymentRefundedMessage,
} from '../domain/message-templates';

type CompletedEvent = DomainEvent & {
  type: 'PaymentCompleted';
  paymentId: string;
  userId: string;
  reference: string;
};

type FailedEvent = DomainEvent & {
  type: 'PaymentFailed';
  paymentId: string;
  userId: string;
  reference: string;
  reason?: string;
};

type RefundedEvent = DomainEvent & {
  type: 'PaymentRefunded';
  paymentId: string;
  userId: string;
  reference: string;
};

const NOTIFICATION_CHANNELS: readonly NotificationChannel[] = [
  'SMS',
  'PUSH',
];

interface NotificationConfig {
  readonly maxAttempts: number;
  readonly retryDelayMs: number;
}

const DEFAULT_CONFIG: NotificationConfig = {
  maxAttempts: MAX_NOTIFICATION_ATTEMPTS,
  retryDelayMs: 1000,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class NotificationService {
  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repository: NotificationRepository,
    @Inject(SMS_PROVIDER_PORT)
    private readonly smsProvider: SmsProviderPort,
    @Inject(PUSH_PROVIDER_PORT)
    private readonly pushProvider: PushProviderPort,
    @Inject(EVENT_BUS_PORT)
    private readonly eventBus: EventBusPort,
    @Inject(CLOCK_PORT)
    @Optional()
    private readonly clock: ClockPort,
    @Optional()
    private readonly config: NotificationConfig = DEFAULT_CONFIG,
  ) {}

  onModuleInit(): void {
    this.eventBus.subscribe(
      'PaymentCompleted',
      (event) => this.handlePaymentCompleted(event as CompletedEvent),
      'notifications',
    );
    this.eventBus.subscribe(
      'PaymentFailed',
      (event) => this.handlePaymentFailed(event as FailedEvent),
      'notifications',
    );
    this.eventBus.subscribe(
      'PaymentRefunded',
      (event) => this.handlePaymentRefunded(event as RefundedEvent),
      'notifications',
    );
  }

  async handlePaymentCompleted(event: CompletedEvent): Promise<void> {
    await this.createAndDeliverNotifications({
      paymentId: event.paymentId,
      userId: event.userId,
      message: paymentCompletedMessage({ reference: event.reference }),
    });
  }

  async handlePaymentFailed(event: FailedEvent): Promise<void> {
    await this.createAndDeliverNotifications({
      paymentId: event.paymentId,
      userId: event.userId,
      message: paymentFailedMessage({
        reference: event.reference,
        reason: event.reason,
      }),
    });
  }

  async handlePaymentRefunded(event: RefundedEvent): Promise<void> {
    await this.createAndDeliverNotifications({
      paymentId: event.paymentId,
      userId: event.userId,
      message: paymentRefundedMessage({ reference: event.reference }),
    });
  }

  private async createAndDeliverNotifications(input: {
    paymentId: string;
    userId: string;
    message: string;
  }): Promise<void> {
    for (const channel of NOTIFICATION_CHANNELS) {
      const existing = await this.repository.findByPaymentAndChannel(
        input.paymentId,
        channel,
      );
      if (existing) {
        continue;
      }

      const notification = await this.repository.create({
        userId: input.userId,
        paymentId: input.paymentId,
        channel,
        message: input.message,
      });

      await this.deliverNotification(notification);
    }
  }

  private async deliverNotification(notification: Notification): Promise<void> {
    const send = this.senderFor(notification);

    while (true) {
      if (notification.attemptCount >= this.config.maxAttempts) {
        await this.repository.markUndelivered(notification.notificationId);
        return;
      }

      const nextAttempt = nextAttemptCount(notification.attemptCount);

      try {
        await send();
        await this.repository.markSent(notification.notificationId, nextAttempt);
        return;
      } catch {
        notification =
          (await this.repository.incrementAttempt(
            notification.notificationId,
          )) ?? notification;

        if (!canRetry(notification.attemptCount)) {
          await this.repository.markUndelivered(notification.notificationId);
          return;
        }

        await sleep(this.config.retryDelayMs);

        const refreshed = await this.repository.findById(
          notification.notificationId,
        );
        if (refreshed) {
          notification = refreshed;
        }
      }
    }
  }

  private senderFor(notification: Notification): () => Promise<void> {
    if (notification.channel === 'SMS') {
      return () =>
        this.smsProvider.send({
          to: notification.userId,
          message: notification.message,
        });
    }
    if (notification.channel === 'PUSH') {
      return () =>
        this.pushProvider.send({
          userId: notification.userId,
          title: 'PayLink',
          body: notification.message,
        });
    }
    return async () => {
      throw new Error(`Unsupported notification channel: ${notification.channel}`);
    };
  }
}
