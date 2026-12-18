import { EventEmitter } from 'node:events';
import type {
  Channel,
  ChannelModel,
  ConfirmChannel,
  ConsumeMessage,
  RecoveryOptions,
  RecoveringChannelModel,
} from 'amqplib';
import type { DomainEvent } from '../events';
import { RabbitMqEventBus } from './rabbitmq-event-bus';

interface FakeChannel extends EventEmitter {
  assertExchange: jest.Mock<Promise<unknown>, [string, string, unknown]>;
  assertQueue: jest.Mock<Promise<unknown>, [string, unknown]>;
  bindQueue: jest.Mock<Promise<unknown>, [string, string, string]>;
  prefetch: jest.Mock<Promise<unknown>, [number]>;
  consume: jest.Mock<
    Promise<{ consumerTag: string }>,
    [string, (message: ConsumeMessage | null) => void, { noAck: boolean }]
  >;
  ack: jest.Mock<void, [ConsumeMessage]>;
  nack: jest.Mock<void, [ConsumeMessage, boolean, boolean]>;
  publish: jest.Mock<boolean, [string, string, Buffer, Record<string, unknown>]>;
  waitForConfirms: jest.Mock<Promise<void>, []>;
  close: jest.Mock<Promise<void>, []>;
}

function fakeChannel(): FakeChannel {
  return Object.assign(new EventEmitter(), {
    assertExchange: jest.fn(async () => ({})),
    assertQueue: jest.fn(async () => ({})),
    bindQueue: jest.fn(async () => ({})),
    prefetch: jest.fn(async () => ({})),
    consume: jest.fn(async () => ({ consumerTag: 'consumer-tag' })),
    ack: jest.fn(),
    nack: jest.fn(),
    publish: jest.fn(() => true),
    waitForConfirms: jest.fn(async () => undefined),
    close: jest.fn(async () => undefined),
  }) as FakeChannel;
}

function paymentEvent(): DomainEvent {
  return {
    type: 'PaymentCompleted',
    occurredAt: '2026-12-18T10:00:00.000Z',
    paymentId: 'payment-1',
    reference: 'PL-20261218-00000001',
    userId: 'user-1',
    billAmount: '100.00',
    fee: '2.50',
    channel: 'APP',
  };
}

function setupBus(
  handler: (event: DomainEvent) => Promise<void>,
): {
  bus: RabbitMqEventBus;
  publisher: FakeChannel;
  consumer: FakeChannel;
} {
  const topology = fakeChannel();
  const consumer = fakeChannel();
  const publisher = fakeChannel();
  const connection = Object.assign(new EventEmitter(), {
    createChannel: jest
      .fn()
      .mockResolvedValueOnce(topology as unknown as Channel)
      .mockResolvedValueOnce(consumer as unknown as Channel),
    createConfirmChannel: jest.fn(async () => publisher as unknown as ConfirmChannel),
    waitForConnect: jest.fn(async () => connection),
    close: jest.fn(async () => undefined),
  }) as unknown as RecoveringChannelModel;
  const connect = jest.fn(
    async (_url: string, options: { recovery: RecoveryOptions }) => {
      const setup = options.recovery.setup as (
        model: ChannelModel,
      ) => Promise<void>;
      await setup(connection as unknown as ChannelModel);
      return connection;
    },
  );
  const bus = new RabbitMqEventBus(
    'amqp://localhost',
    connect as unknown as (
      url: string,
      options: { recovery: { initialMaxRetries?: number; maxRetries?: number } },
    ) => Promise<RecoveringChannelModel>,
  );
  bus.subscribe('PaymentCompleted', handler, 'notifications');
  return { bus, publisher, consumer };
}

describe('RabbitMqEventBus', () => {
  it('publishes persistent confirmed events and acknowledges successful handlers', async () => {
    const handler = jest.fn(async () => undefined);
    const { bus, publisher, consumer } = setupBus(handler);
    let delivery: ((message: ConsumeMessage | null) => void) | undefined;
    consumer.consume.mockImplementation(
      async (_queue, onMessage) => {
        delivery = onMessage;
        return { consumerTag: 'consumer-tag' };
      },
    );

    await bus.onApplicationBootstrap();
    const event = paymentEvent();
    await bus.publish(event);

    expect(publisher.publish).toHaveBeenCalledWith(
      'paylink.domain.events',
      'PaymentCompleted',
      expect.any(Buffer),
      expect.objectContaining({
        contentType: 'application/json',
        deliveryMode: 2,
        persistent: true,
        mandatory: true,
        type: 'PaymentCompleted',
      }),
    );
    expect(publisher.waitForConfirms).toHaveBeenCalledTimes(1);
    expect(consumer.assertQueue).toHaveBeenCalledWith(
      'paylink.notifications.PaymentCompleted',
      expect.objectContaining({
        durable: true,
        arguments: expect.objectContaining({
          'x-queue-type': 'quorum',
          'x-delivery-limit': 5,
        }),
      }),
    );

    const message = {
      content: Buffer.from(JSON.stringify(event)),
      properties: {},
      fields: {},
    } as ConsumeMessage;
    delivery?.(message);
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(handler).toHaveBeenCalledWith(event);
    expect(consumer.ack).toHaveBeenCalledWith(message);
  });

  it('requeues failed handlers for bounded redelivery', async () => {
    const handler = jest.fn(async () => {
      throw new Error('temporary handler failure');
    });
    const { bus, consumer } = setupBus(handler);
    let delivery: ((message: ConsumeMessage | null) => void) | undefined;
    consumer.consume.mockImplementation(
      async (_queue, onMessage) => {
        delivery = onMessage;
        return { consumerTag: 'consumer-tag' };
      },
    );

    await bus.onApplicationBootstrap();
    const message = {
      content: Buffer.from(JSON.stringify(paymentEvent())),
      properties: {},
      fields: {},
    } as ConsumeMessage;
    delivery?.(message);
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(consumer.nack).toHaveBeenCalledWith(message, false, true);
    expect(consumer.ack).not.toHaveBeenCalled();
  });

  it('rejects events that have no registered durable consumer queue', async () => {
    const { bus, publisher } = setupBus(async () => undefined);
    publisher.publish.mockImplementation(
      (_exchange, _routingKey, _content, options) => {
        publisher.emit('return', {
          properties: { messageId: options.messageId },
        });
        return true;
      },
    );
    await bus.onApplicationBootstrap();

    await expect(bus.publish(paymentEvent())).rejects.toThrow(
      'RabbitMQ has no durable consumer queue bound for PaymentCompleted',
    );
  });

  it('requires stable consumer names', () => {
    const bus = new RabbitMqEventBus('amqp://localhost');
    expect(() => bus.subscribe('PaymentCompleted', async () => undefined)).toThrow(
      'RabbitMQ subscriptions require a stable consumer name',
    );
  });
});
