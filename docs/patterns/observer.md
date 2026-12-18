# Pattern: Observer (Notifications module)

## Problem it solves

Payments must not own notification delivery logic or call SMS and push providers directly. `NotificationService` subscribes to `PaymentCompleted`, `PaymentFailed`, and `PaymentRefunded` through `EventBusPort`; it creates and delivers notifications without Payments knowing which notification channels or adapters are configured.

## Code before

The Notifications module did not exist before its implementation, so there is no earlier notification handler to present as a plain pre-refactor implementation. The event and port contracts already existed in `src/shared`. Implementation and test history is recorded in commits `d5ee2bf` (observer/retry/provider tests) and `b6bac03` (service implementation).

## AI prompt and answer evidence

The exact prompt text was not retained. The `docs/prompt-log.md` Notifications row preserves a structured prompt summary: subscribe to the three payment events, create SMS and PUSH notifications, retry provider failures up to three total attempts, and ensure notification failure does not alter payment state. Its answer summary records the observer service, persistence, provider ports/adapters, retries, deduplication, and user-scoped API.

## Critique and trade-offs

- The prompt-log entry records concrete implementation mistakes that were corrected: provider tokens were imported type-only, interfaces were injected without their Symbol tokens, and the controller was registered as a provider rather than a controller. These are documented corrections, not claims about an unavailable answer transcript.
- The in-process bus awaits handlers sequentially. A slow notification provider or retry delay can therefore extend the publisher's request even though handler failures are isolated. RabbitMQ mode with the optional worker moves delivery to a separate process.
- RabbitMQ persistence does not close the gap between a committed database transaction and publishing its event; there is no transactional outbox. Redelivery is possible, so notification creation deduplicates by payment and channel.
- SMS and PUSH adapters are mocks, not production delivery integrations.

## Final code and tests

- [`notification.service.ts`](../../src/modules/notifications/application/notification.service.ts)
- [`event-bus.ts`](../../src/shared/event-bus.ts)
- [`notification.service.spec.ts`](../../src/modules/notifications/application/notification.service.spec.ts)
- Provider ports/adapters and in-memory repository are in `src/modules/notifications/domain`, `infrastructure`, and `testing`.

The tests cover event handling, both channels, duplicate-event deduplication, retry success/failure, and notification failure isolation. PostgreSQL notification integration tests are recorded in the process log and run by `npm run test:int`.

## Folders

| Pattern | Folders |
|---|---|
| Observer | `src/modules/notifications/application`, `src/modules/notifications/domain`, `src/modules/notifications/infrastructure` |
