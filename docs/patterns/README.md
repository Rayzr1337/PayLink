# Pattern catalogue

| Pattern | Note | Implementation folders |
|---|---|---|
| Adapter | [Adapter and Factory](adapter-and-factory.md) | `src/modules/biller-integration/infrastructure/{electroco,aquaco,topupnet}` |
| Factory | [Adapter and Factory](adapter-and-factory.md) | `src/modules/biller-integration/domain/biller-adapter.factory.ts` |
| State | [State](state.md) | `src/modules/payments/domain` |
| Strategy | [Strategy](strategy.md) | `src/modules/fees/domain` |
| Chain of Responsibility | [Chain of Responsibility](chain-of-responsibility.md) | `src/modules/fraud/domain` |
| Observer | [Observer](observer.md) | `src/modules/notifications/application`, `src/modules/notifications/domain`, `src/modules/notifications/infrastructure` |
| Command | [Command](command.md) | `src/modules/biller-integration/domain/query-status.command.ts`, `src/modules/biller-integration/application`, `src/modules/biller-integration/infrastructure/timeout-scheduler.ts` |

Prompt and answer evidence is uneven. Where the source prompt or answer transcript was not preserved, the individual note says so rather than reconstructing it as a quote.
