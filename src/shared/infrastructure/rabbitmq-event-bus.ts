import {
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import {
  connect,
  type Channel,
  type ChannelModel,
  type ConsumeMessage,
  type ConfirmChannel,
  type RecoveryOptions,
  type RecoveringChannelModel,
} from 'amqplib';
import { randomUUID } from 'node:crypto';
import type { DomainEvent } from '../events';
import type { EventBusPort } from '../event-bus';

const EVENT_EXCHANGE = 'paylink.domain.events';
const DEAD_LETTER_EXCHANGE = 'paylink.domain.events.dead-letter';
const DELIVERY_LIMIT = 5;

interface Subscription {
  type: string;
  consumerName: string;
  handler: (event: DomainEvent) => Promise<void>;
}

type ConnectionFactory = (
  url: string,
  options: { recovery: RecoveryOptions },
) => Promise<RecoveringChannelModel>;

export class RabbitMqEventBus
  implements EventBusPort, OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(RabbitMqEventBus.name);
  private readonly subscriptions: Subscription[] = [];
  private connection: RecoveringChannelModel | undefined;
  private publisher: ConfirmChannel | undefined;
  private started = false;
  private readonly returnedMessageIds = new Set<string>();

  constructor(
    private readonly url: string,
    private readonly connectionFactory: ConnectionFactory = connect,
  ) {}

  subscribe<T extends DomainEvent>(
    type: T['type'],
    handler: (event: T) => Promise<void>,
    consumerName?: string,
  ): void {
    if (this.started) {
      throw new Error('RabbitMQ subscriptions must be registered before startup');
    }
    if (!consumerName || !/^[a-zA-Z0-9._-]{1,80}$/.test(consumerName)) {
      throw new Error(
        'RabbitMQ subscriptions require a stable consumer name (1-80 safe characters)',
      );
    }
    if (
      this.subscriptions.some(
        (subscription) =>
          subscription.type === type &&
          subscription.consumerName === consumerName,
      )
    ) {
      throw new Error(
        `Duplicate RabbitMQ consumer ${consumerName} for ${type}`,
      );
    }
    this.subscriptions.push({
      type,
      consumerName,
      handler: (event) => handler(event as T),
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.url.trim()) {
      throw new Error('A RabbitMQ URL is required');
    }
    const connection = await this.connectionFactory(this.url, {
      recovery: {
        initialMaxRetries: 5,
        maxRetries: Infinity,
        setup: async (model: ChannelModel) => this.setup(model),
      },
    });
    connection.on('error', (error) => {
      this.logger.error('RabbitMQ connection error', error.stack);
    });
    connection.on('disconnect', (error) => {
      this.logger.error('RabbitMQ connection lost; automatic recovery is active', error.stack);
    });
    this.connection = connection;
    await connection.waitForConnect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.connection?.close();
  }

  async publish(event: DomainEvent): Promise<void> {
    const publisher = this.publisher;
    if (!publisher) {
      throw new Error('RabbitMQ event bus is not connected');
    }

    const messageId = randomUUID();
    this.returnedMessageIds.delete(messageId);
    publisher.publish(
      EVENT_EXCHANGE,
      event.type,
      Buffer.from(JSON.stringify(event)),
      {
        contentType: 'application/json',
        deliveryMode: 2,
        messageId,
        persistent: true,
        timestamp: Date.now(),
        type: event.type,
        mandatory: true,
      },
    );
    await publisher.waitForConfirms();
    if (this.returnedMessageIds.delete(messageId)) {
      throw new Error(
        `RabbitMQ has no durable consumer queue bound for ${event.type}`,
      );
    }
  }

  private async setup(model: ChannelModel): Promise<void> {
    const topologyChannel = await model.createChannel();
    await this.assertTopology(topologyChannel);
    await topologyChannel.close();

    this.publisher = await model.createConfirmChannel();
    this.publisher.on('error', (error) => {
      this.logger.error('RabbitMQ publisher channel error', error.stack);
    });
    this.publisher.on('return', (message) => {
      const messageId = message.properties.messageId;
      if (typeof messageId === 'string') {
        this.returnedMessageIds.add(messageId);
      }
    });
    await this.assertTopology(this.publisher);

    await Promise.all(
      this.subscriptions.map((subscription) =>
        this.startConsumer(model, subscription),
      ),
    );
    this.started = true;
  }

  private async assertTopology(channel: Channel): Promise<void> {
    await channel.assertExchange(EVENT_EXCHANGE, 'topic', { durable: true });
    await channel.assertExchange(DEAD_LETTER_EXCHANGE, 'direct', {
      durable: true,
    });
  }

  private async startConsumer(
    model: ChannelModel,
    subscription: Subscription,
  ): Promise<void> {
    const channel = await model.createChannel();
    channel.on('error', (error) => {
      this.logger.error('RabbitMQ consumer channel error', error.stack);
    });
    await this.assertTopology(channel);
    await channel.prefetch(1);

    const queue = this.queueName(subscription);
    const deadLetterQueue = `${queue}.dead-letter`;
    await channel.assertQueue(deadLetterQueue, { durable: true });
    await channel.assertQueue(queue, {
      durable: true,
      arguments: {
        'x-queue-type': 'quorum',
        'x-delivery-limit': DELIVERY_LIMIT,
        'x-dead-letter-exchange': DEAD_LETTER_EXCHANGE,
        'x-dead-letter-routing-key': deadLetterQueue,
      },
    });
    await channel.bindQueue(queue, EVENT_EXCHANGE, subscription.type);
    await channel.bindQueue(
      deadLetterQueue,
      DEAD_LETTER_EXCHANGE,
      deadLetterQueue,
    );
    await channel.consume(
      queue,
      (message) => {
        if (!message) {
          this.logger.warn(`RabbitMQ consumer cancelled: ${queue}`);
          return;
        }
        void this.deliver(channel, message, subscription).catch((error: unknown) => {
          this.logger.error(
            `RabbitMQ delivery handling failed for ${subscription.type}`,
            this.errorText(error),
          );
        });
      },
      { noAck: false },
    );
  }

  private async deliver(
    channel: Channel,
    message: ConsumeMessage,
    subscription: Subscription,
  ): Promise<void> {
    let payload: unknown;
    try {
      payload = JSON.parse(message.content.toString('utf8')) as unknown;
    } catch (error: unknown) {
      this.logger.error(
        `Discarding malformed RabbitMQ event for ${subscription.type}`,
        this.errorText(error),
      );
      channel.nack(message, false, false);
      return;
    }

    if (!this.isEvent(payload, subscription.type)) {
      this.logger.error(
        `Discarding invalid RabbitMQ event for ${subscription.type}`,
      );
      channel.nack(message, false, false);
      return;
    }

    try {
      await subscription.handler(payload);
    } catch (error: unknown) {
      this.logger.error(
        `RabbitMQ handler failed for ${subscription.type}; requeueing`,
        this.errorText(error),
      );
      channel.nack(message, false, true);
      return;
    }
    channel.ack(message);
  }

  private isEvent(value: unknown, type: string): value is DomainEvent {
    return (
      typeof value === 'object' &&
      value !== null &&
      'type' in value &&
      value.type === type &&
      'occurredAt' in value &&
      typeof value.occurredAt === 'string'
    );
  }

  private queueName(subscription: Subscription): string {
    return `paylink.${subscription.consumerName}.${subscription.type}`;
  }

  private errorText(error: unknown): string {
    return error instanceof Error ? error.stack ?? error.message : String(error);
  }
}
