import { Test } from '@nestjs/testing';
import { NOTIFICATION_REPOSITORY } from './modules/notifications/application/notification-repository.port';
import { NotificationService } from './modules/notifications/application/notification.service';
import { WorkerModule } from './worker.module';

describe('WorkerModule', () => {
  it('resolves the real notification consumer and repository providers', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule],
    }).compile();

    expect(moduleRef.get(NotificationService)).toBeInstanceOf(
      NotificationService,
    );
    expect(moduleRef.get(NOTIFICATION_REPOSITORY)).toBeDefined();

    await moduleRef.close();
  });
});
