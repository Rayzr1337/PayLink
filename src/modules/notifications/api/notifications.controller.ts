import {
  Controller,
  Get,
  Inject,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { UserRecord } from '../../accounts-wallet/application/ports/user-repository.port';
import { AuthGuard } from '../../accounts-wallet/api/auth/auth.guard';
import { CurrentUser } from '../../accounts-wallet/api/auth/current-user.decorator';
import { NotificationService } from '../application/notification.service';
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepository,
} from '../application/notification-repository.port';
import { parsePagination } from './pagination';

@Controller('notifications')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationService,
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repository: NotificationRepository,
  ) {}

  @Get()
  async listNotifications(
    @CurrentUser() user: UserRecord,
    @Query() query: Record<string, unknown>,
  ) {
    const { page, pageSize } = parsePagination(query ?? {});
    const result = await this.repository.findByUserId(user.userId, {
      page,
      pageSize,
    });

    return {
      items: result.items.map((notification) => ({
        notificationId: notification.notificationId,
        paymentId: notification.paymentId,
        channel: notification.channel,
        status: notification.status,
        attemptCount: notification.attemptCount,
        message: notification.message,
        createdAtUtc: notification.createdAtUtc.toISOString(),
      })),
      page,
      pageSize,
      total: result.total,
      totalPages: result.total === 0 ? 0 : Math.ceil(result.total / pageSize),
    };
  }
}
