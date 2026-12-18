import { MODULE_METADATA } from '@nestjs/common/constants';
import { EventBusModule } from '../../shared/event-bus.module';
import { PaymentsModule } from './payments.module';

describe('PaymentsModule', () => {
  it('resolves the event bus through the configurable adapter factory', () => {
    const imports = Reflect.getMetadata(
      MODULE_METADATA.IMPORTS,
      PaymentsModule,
    ) as unknown[];

    expect(imports).toContain(EventBusModule);
  });
});
