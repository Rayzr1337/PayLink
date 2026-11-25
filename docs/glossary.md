# PayLink Glossary

Shared vocabulary for requirements, diagrams, code, and the prompt log. Use these names exactly. Propose changes through a PR to this file.

## Entities

Names are PascalCase and singular.

| Name | Meaning |
|---|---|
| `User` | Anyone with an account. Has a `role` (CUSTOMER, AGENT, SUPPORT, ADMIN) and a `verificationLevel` (BASIC, VERIFIED) |
| `Wallet` | One per user, in EGP. Has an available balance and a held balance, both computed from the ledger |
| `LedgerEntry` | Insert-only record of one money movement. Never updated or deleted |
| `Biller` | A company that issues bills (ElectroCo, AquaCo, TopUpNet, NetCo) |
| `BillerService` | A payable service of a biller, with required input fields and min/max amounts |
| `Payment` | One bill payment attempt, with a `reference` and an `idempotencyKey` |
| `PaymentStatusHistory` | One row per status change of a payment |
| `FeeRule` | Configured fee for a biller or service (FIXED, PERCENTAGE, TIERED, PROMOTION) |
| `LimitConfig` | Configured limits: daily limit per verification level, min and max single payment |
| `Commission` | Amount owed to an agent for a completed payment |
| `Notification` | An SMS, email, or push message with a channel, status, and attempt count |
| `SettlementRecord` | One line of a biller's settlement file |
| `ReconciliationReport` | Result of comparing payments with a settlement file, including its differences |
| `AuditLog` | Who, when, what, and why for every money movement and admin action |

## Payment statuses

Exactly as in the brief. Written in `UPPER_SNAKE_CASE` in code and as `Initiated`, `FundsHeld`, etc. in diagrams and prose.

| Code | Prose | Final |
|---|---|---|
| `INITIATED` | Initiated | No |
| `FUNDS_HELD` | FundsHeld | No |
| `SENT_TO_BILLER` | SentToBiller | No |
| `UNKNOWN` | Unknown | No |
| `FAILED` | Failed | No |
| `COMPLETED` | Completed | No (only exit: support-approved refund, FR-27) |
| `REJECTED` | Rejected | Yes |
| `REFUNDED` | Refunded | Yes |

## Ledger entry types

| Type | Meaning |
|---|---|
| `TOP_UP` | Money added to a wallet by simulated card or agent cash |
| `HOLD` | Moves funds from available to held when a payment passes fraud checks |
| `HOLD_RELEASE` | Returns reserved funds from held to available when a payment fails |
| `CHARGE` | Turns held funds into a final deduction when the biller confirms |
| `FEE_INCOME` | Credits PayLink's own wallet with the service fee on a completed payment |
| `COMMISSION` | Credits an agent's wallet with their commission on a completed payment |
| `REFUND` | Returns funds from a completed charge after support approves a refund request (optional, FR-27) |

## Enumerations

| Concept | Values |
|---|---|
| User role | `CUSTOMER`, `AGENT`, `SUPPORT`, `ADMIN` |
| Verification level | `BASIC`, `VERIFIED` |
| Payment channel | `APP`, `AGENT_TERMINAL` |
| Notification channel | `SMS`, `EMAIL`, `PUSH` |
| Notification status | `PENDING`, `SENT`, `UNDELIVERED` |
| Fee rule type | `FIXED`, `PERCENTAGE`, `TIERED`, `PROMOTION` |

## Fraud rules

`DailyLimitRule`, `VelocityRule`, `BlockedAccountRule`

## Modules

1. Accounts & Wallet
2. Biller Catalog
3. Payment Processing
4. Biller Integration
5. Fees & Commissions
6. Notifications
7. Fraud Checks
8. Reconciliation

## Conventions

- Say "available balance" and "held balance", never "balance" alone.
- A **hold** is reserved money. A **charge** is the final deduction.
- **Reference** is the PayLink payment ID sent to billers.
- Say "biller", never "provider". "Provider" is reserved for the SMS provider.
- Money is always `Decimal` in EGP, never floating point.
- Timestamps are in UTC.
- An agent is a `User` with role `AGENT`, not a separate entity.


