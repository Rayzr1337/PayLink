import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { currentTransaction } from '../../../prisma/transaction-context';
import { PrismaService } from '../../../prisma/prisma.service';
import type { Notification, NotificationPage } from '../domain/notification';
import type { NotificationRepository } from '../application/notification-repository.port';

type NotificationRow = Prisma.NotificationGetPayload<object>;

@Injectable()
export class PrismaNotificationRepository implements NotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: {
    userId: string;
    paymentId: string;
    channel: 'SMS' | 'EMAIL' | 'PUSH';
    message: string;
  }): Promise<Notification> {
    const row = await this.client().notification.create({
      data: {
        userId: input.userId,
        paymentId: input.paymentId,
        channel: input.channel,
        status: 'PENDING',
        attemptCount: 0,
      },
    });
    return this.toNotification(row);
  }

  async findById(notificationId: string): Promise<Notification | null> {
    const row = await this.client().notification.findUnique({
      where: { notificationId },
    });
    return row ? this.toNotification(row) : null;
  }

  async findByPaymentAndChannel(
    paymentId: string,
    channel: 'SMS' | 'EMAIL' | 'PUSH',
  ): Promise<Notification | null> {
    const row = await this.client().notification.findFirst({
      where: { paymentId, channel },
    });
    return row ? this.toNotification(row) : null;
  }

  async findByUserId(
    userId: string,
    options: { page: number; pageSize: number },
  ): Promise<NotificationPage> {
    const skip = (options.page - 1) * options.pageSize;
    const [rows, total] = await Promise.all([
      this.client().notification.findMany({
        where: { userId },
        orderBy: [{ createdAtUtc: 'desc' }, { notificationId: 'desc' }],
        skip,
        take: options.pageSize,
      }),
      this.client().notification.count({ where: { userId } }),
    ]);
    return {
      items: rows.map((row) => this.toNotification(row)),
      total,
    };
  }

  async markSent(
    notificationId: string,
    attemptCount: number,
  ): Promise<void> {
    await this.client().notification.update({
      where: { notificationId },
      data: { status: 'SENT', attemptCount },
    });
  }

  async incrementAttempt(
    notificationId: string,
  ): Promise<Notification | null> {
    const row = await this.client().notification.updateMany({
      where: {
        notificationId,
        status: 'PENDING',
        attemptCount: { lt: 3 },
      },
      data: { attemptCount: { increment: 1 } },
    });
    if (row.count === 0) {
      return null;
    }
    return this.findById(notificationId);
  }

  async markUndelivered(notificationId: string): Promise<void> {
    await this.client().notification.update({
      where: { notificationId },
      data: { status: 'UNDELIVERED' },
    });
  }

  private client(): Prisma.TransactionClient | PrismaService {
    return currentTransaction() ?? this.prisma;
  }

  private toNotification(row: NotificationRow): Notification {
    return {
      notificationId: row.notificationId,
      userId: row.userId,
      paymentId: row.paymentId,
      channel: row.channel as 'SMS' | 'EMAIL' | 'PUSH',
      status: row.status as 'PENDING' | 'SENT' | 'UNDELIVERED',
      attemptCount: row.attemptCount,
      message: '',
      createdAtUtc: new Date(row.createdAtUtc.getTime()),
    };
  }
}
