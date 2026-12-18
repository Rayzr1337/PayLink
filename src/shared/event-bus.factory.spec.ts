import { createEventBus } from './event-bus.factory';
import { InProcessEventBus } from './event-bus';
import { RabbitMqEventBus } from './infrastructure/rabbitmq-event-bus';

describe('createEventBus', () => {
  it('uses the in-process adapter by default', () => {
    expect(createEventBus({})).toBeInstanceOf(InProcessEventBus);
  });

  it('selects RabbitMQ when configured', () => {
    expect(
      createEventBus({
        driver: 'rabbitmq',
        rabbitMqUrl: 'amqp://localhost',
      }),
    ).toBeInstanceOf(RabbitMqEventBus);
  });

  it('requires a broker URL for RabbitMQ', () => {
    expect(() => createEventBus({ driver: 'rabbitmq' })).toThrow(
      'RABBITMQ_URL is required when EVENT_BUS_DRIVER=rabbitmq',
    );
  });

  it('rejects unknown adapters explicitly', () => {
    expect(() => createEventBus({ driver: 'unknown' })).toThrow(
      'Unsupported EVENT_BUS_DRIVER: unknown',
    );
  });
});
