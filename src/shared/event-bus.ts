import { Injectable, Logger } from '@nestjs/common';
import type { DomainEvent } from './events';

type EventHandler = (event: DomainEvent) => Promise<void>;

export interface EventBusPort {
  publish(event: DomainEvent): Promise<void>;
  subscribe<T extends DomainEvent>(
    type: T['type'],
    handler: (event: T) => Promise<void>,
  ): void;
}

@Injectable()
export class InProcessEventBus implements EventBusPort {
  private readonly logger = new Logger(InProcessEventBus.name);
  private readonly handlers = new Map<string, EventHandler[]>();

  async publish(event: DomainEvent): Promise<void> {
    const handlers = this.handlers.get(event.type) ?? [];

    for (const handler of [...handlers]) {
      try {
        await handler(event);
      } catch (error: unknown) {
        this.logger.error(
          `Event handler failed for ${event.type}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  subscribe<T extends DomainEvent>(
    type: T['type'],
    handler: (event: T) => Promise<void>,
  ): void {
    const handlers = this.handlers.get(type) ?? [];
    handlers.push((event) => handler(event as T));
    this.handlers.set(type, handlers);
  }
}
