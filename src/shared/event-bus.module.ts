import { Module } from '@nestjs/common';
import { EVENT_BUS_PORT } from './ports';
import { createEventBus } from './event-bus.factory';

@Module({
  providers: [
    {
      provide: EVENT_BUS_PORT,
      useFactory: () =>
        createEventBus({
          driver: process.env.EVENT_BUS_DRIVER,
          rabbitMqUrl: process.env.RABBITMQ_URL,
        }),
    },
  ],
  exports: [EVENT_BUS_PORT],
})
export class EventBusModule {}
