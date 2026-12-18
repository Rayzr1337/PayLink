import { Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { InProcessEventBus, type EventBusPort } from './event-bus';
import { EventBusModule } from './event-bus.module';
import { EVENT_BUS_PORT } from './ports';

const PRODUCER_BUS = 'PRODUCER_BUS';
const CONSUMER_BUS = 'CONSUMER_BUS';

@Module({
  imports: [EventBusModule],
  providers: [
    {
      provide: PRODUCER_BUS,
      inject: [EVENT_BUS_PORT],
      useFactory: (eventBus: EventBusPort) => eventBus,
    },
  ],
  exports: [PRODUCER_BUS],
})
class ProducerModule {}

@Module({
  imports: [EventBusModule],
  providers: [
    {
      provide: CONSUMER_BUS,
      inject: [EVENT_BUS_PORT],
      useFactory: (eventBus: EventBusPort) => eventBus,
    },
  ],
  exports: [CONSUMER_BUS],
})
class ConsumerModule {}

describe('EventBusModule', () => {
  it('shares one bus instance between producer and consumer modules', async () => {
    const eventBus = new InProcessEventBus();
    const received: unknown[] = [];
    const moduleRef = await Test.createTestingModule({
      imports: [ProducerModule, ConsumerModule],
    })
      .overrideProvider(EVENT_BUS_PORT)
      .useValue(eventBus)
      .compile();

    const producer = moduleRef.get<EventBusPort>(PRODUCER_BUS);
    const consumer = moduleRef.get<EventBusPort>(CONSUMER_BUS);
    consumer.subscribe('PaymentCompleted', async (event) => {
      received.push(event);
    }, 'test-consumer');
    const event = {
      type: 'PaymentCompleted',
      occurredAt: '2026-12-18T10:00:00.000Z',
      paymentId: 'payment-1',
      reference: 'PL-20261218-00000001',
      userId: 'user-1',
      billAmount: '100.00',
      fee: '2.50',
      channel: 'APP',
    } as const;

    expect(producer).toBe(consumer);
    await producer.publish(event);
    expect(received).toEqual([event]);

    await moduleRef.close();
  });
});
