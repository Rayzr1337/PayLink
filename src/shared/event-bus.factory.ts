import { InProcessEventBus, type EventBusPort } from './event-bus';
import { RabbitMqEventBus } from './infrastructure/rabbitmq-event-bus';

export interface EventBusConfiguration {
  driver?: string;
  rabbitMqUrl?: string;
}

export function createEventBus(
  configuration: EventBusConfiguration,
): EventBusPort {
  const driver = configuration.driver?.trim().toLowerCase() || 'in-process';
  switch (driver) {
    case 'in-process':
      return new InProcessEventBus();
    case 'rabbitmq': {
      const url = configuration.rabbitMqUrl?.trim();
      if (!url) {
        throw new Error('RABBITMQ_URL is required when EVENT_BUS_DRIVER=rabbitmq');
      }
      return new RabbitMqEventBus(url);
    }
    default:
      throw new Error(`Unsupported EVENT_BUS_DRIVER: ${driver}`);
  }
}
