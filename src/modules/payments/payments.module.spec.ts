import { MODULE_METADATA } from '@nestjs/common/constants';
import { EVENT_BUS_PORT } from '../../shared/ports';
import { InProcessEventBus } from '../../shared/event-bus';
import { PaymentsModule } from './payments.module';

describe('PaymentsModule', () => {
  it('uses the real in-process event bus adapter by default', () => {
    const providers = Reflect.getMetadata(
      MODULE_METADATA.PROVIDERS,
      PaymentsModule,
    ) as Array<{ provide?: unknown; useClass?: unknown }>;

    expect(
      providers.find((provider) => provider.provide === EVENT_BUS_PORT)
        ?.useClass,
    ).toBe(InProcessEventBus);
  });
});
