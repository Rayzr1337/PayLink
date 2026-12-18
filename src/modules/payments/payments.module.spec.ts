import { MODULE_METADATA } from '@nestjs/common/constants';
import { EVENT_BUS_PORT } from '../../shared/ports';
import { PaymentsModule } from './payments.module';

describe('PaymentsModule', () => {
  it('resolves the event bus through the configurable adapter factory', () => {
    const providers = Reflect.getMetadata(
      MODULE_METADATA.PROVIDERS,
      PaymentsModule,
    ) as Array<{
      provide?: unknown;
      useClass?: unknown;
      useFactory?: () => unknown;
    }>;

    expect(
      typeof providers.find((provider) => provider.provide === EVENT_BUS_PORT)
        ?.useFactory,
    ).toBe('function');
  });
});
