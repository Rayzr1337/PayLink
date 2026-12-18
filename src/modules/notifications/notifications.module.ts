import { Module } from '@nestjs/common';
import { SystemClock } from '../../shared/clock';
import { InProcessEventBus } from '../../shared/event-bus';
import {
  CLOCK_PORT,
  EVENT_BUS_PORT,
} from '../../shared/ports';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthGuard } from '../accounts-wallet/api/auth/auth.guard';
import {
  USER_REPOSITORY,
} from '../accounts-wallet/application/ports/user-repository.port';
import { PrismaUserRepository } from '../accounts-wallet/infrastructure/prisma-user.repository';
import { NotificationsController } from './api/notifications.controller';
import { NotificationService } from './application/notification.service';
import {
  NOTIFICATION_REPOSITORY,
} from './application/notification-repository.port';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository';
import { SmsProviderAdapter } from './infrastructure/sms-provider.adapter';
import {
  SMS_PROVIDER_PORT,
} from './domain/provider-ports';
import { PushProviderAdapter } from './infrastructure/push-provider.adapter';
import {
  PUSH_PROVIDER_PORT,
} from './domain/provider-ports';

@Module({
  imports: [PrismaModule],
  providers: [
    { provide: USER_REPOSITORY, useClass: PrismaUserRepository },
    { provide: NOTIFICATION_REPOSITORY, useClass: PrismaNotificationRepository },
    { provide: SMS_PROVIDER_PORT, useClass: SmsProviderAdapter },
    { provide: PUSH_PROVIDER_PORT, useClass: PushProviderAdapter },
    { provide: EVENT_BUS_PORT, useClass: InProcessEventBus },
    { provide: CLOCK_PORT, useClass: SystemClock },
    AuthGuard,
    NotificationService,
  ],
  controllers: [NotificationsController],
  exports: [NotificationService, NOTIFICATION_REPOSITORY],
})
export class NotificationsModule {}
