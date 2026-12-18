import { Injectable, Logger } from '@nestjs/common';
import type { DomainEvent } from './events';

type EventHandler = (event: DomainEvent) => Promise<void>;

export interface EventBusPort {
  publish(event: DomainEvent): Promise<void>;
  subscribe<T extends DomainEvent>(
    type: T['type'],
    handler: (event: T) => Promise<void>,
    consumerName?: string,
  ): void;
}

@Injectable()
export class InProcessEventBus implements EventBusPort {
  private readonly logger = new Logger(InProcessEventBus.name);
  private readonly handlers = new Map<string, EventHandler[]>();

  async publish(event: DomainEvent): Promise<void> {
    for (const handler of this.snapshotHandlers(event.type)) {
      await this.invokeHandler(handler, event);
    }
  }

  subscribe<T extends DomainEvent>(
    type: T['type'],
    handler: (event: T) => Promise<void>,
    _consumerName?: string,
  ): void {
    const handlers = this.handlers.get(type) ?? [];
    handlers.push((event) => handler(event as T));
    this.handlers.set(type, handlers);
  }

  private snapshotHandlers(type: string): EventHandler[] {
    return [...(this.handlers.get(type) ?? [])];
  }

  private async invokeHandler(
    handler: EventHandler,
    event: DomainEvent,
  ): Promise<void> {
    try {
      await handler(event);
    } catch (error: unknown) {
      this.logHandlerError(event.type, error);
    }
  }

  private logHandlerError(type: string, error: unknown): void {
    this.logger.error(
      `Event handler failed for ${type}`,
      error instanceof Error ? error.stack : String(error),
    );
  }
}
