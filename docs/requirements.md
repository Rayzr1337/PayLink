# PayLink Requirements

See [glossary](glossary.md) for all terms.

## 1. Problem summary

## 2. Stakeholders

## 3. User stories

### 3.1 Accounts and wallet (Rana)

### 3.2 Payments (David)

### FR-8: Bill inquiry before payment

*Priority:* Must
*Story:* As a customer, I want to check a bill and see the amount due, service fee, and total before paying, so that I know what I will pay before I confirm.

*Acceptance criteria*

1. Given an active `Biller` and `BillerService` with live inquiry (like ElectroCo, AquaCo, or TopUpNet), when I enter valid required fields (such as meter number or phone number), then the system shows the bill amount in `Decimal` EGP, the calculated service fee, and the total (`billAmount + serviceFee`).


2. Given a `Biller` without live inquiry (like NetCo), when I pick its `BillerService`, then the system tells me live inquiry is not available and lets me enter an amount within `minAmount` and `maxAmount`.


3. Given a bad meter/account number or a biller that cannot be reached, when I run an inquiry, then the system shows a clear error and does not create a `Payment` or change my `Wallet` available balance or held balance.



---

### FR-9: Pay a bill from the wallet

*Priority:* Must
*Story:* As a customer, I want to pay a bill from my wallet, so that I don't have to queue at the biller's office.

*Acceptance criteria*

1. Given a `Wallet` with enough available balance for `billAmount + serviceFee` and passing fraud checks (`DailyLimitRule`, `VelocityRule`, `BlockedAccountRule`), when I confirm payment, then a `Payment` is created with a `reference`, a `HOLD` `LedgerEntry` moves the total from available balance to held balance, and the `Payment` goes from `Initiated` to `FundsHeld` and `SentToBiller`.


2. Given a `Wallet` with less available balance than `billAmount + serviceFee`, when I confirm payment, then the `Payment` becomes `Rejected`, no `HOLD` `LedgerEntry` is made, and I see why it failed.


3. Given a `Payment` in `SentToBiller`, when the `Biller` confirms right away, then the `Payment` becomes `Completed`, a `CHARGE` `LedgerEntry` takes the total from held balance, a `FEE_INCOME` `LedgerEntry` records the fee, and `PaymentStatusHistory` is updated.


4. Given a `Payment` in `SentToBiller`, when the `Biller` refuses the payment, then the `Payment` becomes `Failed`, a `HOLD_RELEASE` `LedgerEntry` moves the money from held balance back to available balance, and the `Payment` becomes `Refunded`.



---

### FR-10: Idempotent payment requests

*Priority:* Must
*Story:* As a customer, I want repeated payment requests with the same idempotency key to return the first result, so that slow connections do not charge me twice.

*Acceptance criteria*

1. Given a `Payment` that already exists or is running for my user and `idempotencyKey`, when I send the same request again with the same `idempotencyKey`, then the system returns the same `Payment` `reference` and status without making a new `Payment` or `LedgerEntry`.


2. Given a `Completed` `Payment` with an `idempotencyKey`, when a duplicate request with that key arrives, then my `Wallet` available balance and held balance do not change and the `Biller` is not called again.


3. Given an `idempotencyKey` already used with different payment details, when a request reuses that key with a different biller, service, or amount, then the system rejects it with `409 Conflict` and does not touch `Wallet` balances.



---

### FR-11: Strict payment lifecycle state transitions

*Priority:* Must
*Story:* As a system operator, I want payments to follow only allowed state changes, so that wallet money stays accurate and invalid transitions cannot happen.

*Acceptance criteria*

1. Given a `Payment` in a non-final state (`Initiated`, `FundsHeld`, `SentToBiller`, `Unknown`, `Failed`), when a valid event happens (`Initiated -> FundsHeld`, `Initiated -> Rejected`, `FundsHeld -> SentToBiller`, `SentToBiller -> Completed`, `SentToBiller -> Failed`, `SentToBiller -> Unknown`, `Unknown -> Completed`, `Unknown -> Failed`, `Failed -> Refunded`), then the `Payment` moves to that state and adds a row to `PaymentStatusHistory`.


2. Given a `Payment` in a final state (`Completed`, `Rejected`, `Refunded`), when another transition event is sent (outside FR-27 support-approved refund), then the system blocks it and keeps the final status.


3. Given a `Payment` in `Unknown`, when an automatic refund or early `HOLD_RELEASE` is tried before biller confirmation/refusal or reconciliation, then the system blocks it and keeps the money in held balance.



---

### FR-12: Hold funds before calling biller and release on failure

*Priority:* Must
*Story:* As a customer, I want my money placed in a held balance before the biller is called and returned to my available balance if the payment fails, so that concurrent payments cannot overdraw my wallet and failed payments do not lose my money.

*Acceptance criteria*

1. Given two payments from the same `Wallet` arriving at the same time when available balance only covers one, when both are processed, then one records a `HOLD` `LedgerEntry` (`FundsHeld`) and the other becomes `Rejected` so available balance never goes below zero.


2. Given a `Payment` in `FundsHeld`, when the system calls the `Biller`, then the `HOLD` `LedgerEntry` is already saved before the call goes out.


3. Given a `Payment` that becomes `Failed` (from `SentToBiller` or `Unknown`), when failure is recorded, then a `HOLD_RELEASE` `LedgerEntry` moves the money from held balance to available balance and the Payment moves from `Failed` to `Refunded`.


---

### FR-13: Timeout handling and retry schedule for Unknown payments

*Priority:* Must
*Story:* As a customer, I want a payment that times out with a live biller to become Unknown and be retried automatically, so that slow billers do not cause double charges or lost funds.

*Acceptance criteria*

1. Given a live `Biller` (ElectroCo or AquaCo) that takes longer than 10 seconds to reply, when the timeout happens, then the `Payment` moves from `SentToBiller` to `Unknown`, the money stays in held balance, and I am told it is still being processed.


2. Given a `Payment` in `Unknown`, when retries run, then the system checks the `Biller` using the `Payment` `reference` up to 3 times after 1, 5, and 15 minutes.


3. Given a `Payment` in `Unknown`, when a retry gets confirmation, then the `Payment` becomes `Completed` with `CHARGE` and `FEE_INCOME` `LedgerEntry` records; if all 3 retries do not settle it, it stays `Unknown` until reconciliation (`ReconciliationReport`).



---

### FR-14: Asynchronous biller callbacks with duplicate protection

*Priority:* Must
*Story:* As a system operator, I want the system to handle callbacks from TopUpNet and ignore duplicates, so that late updates complete payments once without duplicate charges.

*Acceptance criteria*

1. Given TopUpNet replies "accepted" first and later sends a `"success"` callback for a `Payment` in `SentToBiller` or `Unknown`, when the callback arrives, then the `Payment` becomes `Completed`, `CHARGE` and `FEE_INCOME` `LedgerEntry` rows are added, and receipt notifications are sent.


2. Given TopUpNet sends a `"failed"` callback for a `Payment` in `SentToBiller` or `Unknown`, when the callback is processed, then the `Payment` becomes `Failed`, a `HOLD_RELEASE` `LedgerEntry` moves money from held balance to available balance, and the `Payment` becomes `Refunded`.


3. Given a `Payment` already `Completed` or `Refunded`, when TopUpNet sends a duplicate callback with the same `reference`, then the system returns `200 OK`, ignores the duplicate status change, logs it in `AuditLog`, and adds no extra `LedgerEntry`.



---

### FR-15: Multi-biller protocol and format support

*Priority:* Must
*Story:* As a customer, I want to pay bills across different billers (ElectroCo, AquaCo, TopUpNet, and optionally NetCo), so that I can pay all my bills in one place.

*Acceptance criteria*

1. Given active billers in the catalog, when I inquire or pay for ElectroCo (REST/JSON sync), AquaCo (SOAP XML over HTTP), or TopUpNet (REST/JSON async callback), then each biller adapter formats the request for that `Biller` and maps its result to standard PayLink states.


2. Given AquaCo rejects a payment above the bill amount, when AquaCo returns its error code, then the adapter maps it to a refusal so the `Payment` becomes `Failed` and the hold is released (`Refunded`).


3. Given NetCo is used as an optional daily batch CSV biller, when I submit a NetCo payment, then it stays in `FundsHeld` until the daily CSV batch goes out and moves to `SentToBiller`, settling after the result CSV is processed the next morning.



---


### 3.3 Fees, limits, notifications, reconciliation (Abdulrahman)

#### FR-16: Fees follow the rules in section 2.6, including the promotion period (Priority: Must)

- As a customer, I want my bill payment fee calculated using PayLink's configured fee rules and active promotions, so that I pay the exact EGP amount defined for my biller and payment amount.
- Acceptance Criteria:
  1. Given a `Biller` is `ElectroCo` or `AquaCo` with no active promotion (`FeeRule` type `FIXED`), when a payment is initiated for `350.00` EGP, then the service fee is `2.50` EGP (`Decimal`) and the total payment amount is `352.50` EGP.
  2. Given a `Biller` is `TopUpNet` with no active promotion (`FeeRule` type `PERCENTAGE`), when a payment is initiated for `40.00` EGP (`1.5%` = `0.60` EGP), then the minimum rule applies and the service fee is `1.00` EGP; when initiated for `200.00` EGP (`1.5%` = `3.00` EGP), then the service fee is `3.00` EGP.
  3. Given a `Biller` is `NetCo` with no active promotion (`FeeRule` type `TIERED`), when a payment is initiated for `200.00` EGP, then the service fee is `2.00` EGP; when initiated for `200.01` EGP, then the service fee is `4.00` EGP.
  4. Given a `FeeRule` of type `PROMOTION` is active for a chosen `Biller` within its configured start and end dates (UTC), when a payment is initiated for that `Biller`, then the service fee is `0.00` EGP; when a payment is initiated outside the configured promotion dates, then the standard non-promotional `FeeRule` applies.

---

#### FR-17: An agent can pay on behalf of a customer and earns commission (Priority: Should)

- As an agent, I want to submit a bill payment on behalf of a customer through the terminal and earn commission when the payment completes, so that I receive my `40%` share of the service fee for assisted transactions.
- Acceptance Criteria:
  1. Given a `User` with `role` `AGENT` submits a payment via `AGENT_TERMINAL` with a `2.50` EGP service fee and sufficient available balance on the paying wallet, when the payment transitions from `SentToBiller` to `Completed` (`COMPLETED`), then a `COMMISSION` `LedgerEntry` of `1.00` EGP (`40%` of `2.50` EGP) and a `Commission` record are created, crediting the agent's available balance by `1.00` EGP.
  2. Given a payment initiated via `AGENT_TERMINAL` is in `FundsHeld` or `SentToBiller`, when the biller refuses (`Failed` / `FAILED`) or the payment is `Rejected` (`REJECTED`), then no `COMMISSION` `LedgerEntry` or `Commission` record is created and the agent's available balance does not receive commission.
  3. Given a payment initiated via `AGENT_TERMINAL` has a `0.00` EGP service fee during a `PROMOTION` period, when the payment reaches `Completed` (`COMPLETED`), then the `COMMISSION` `LedgerEntry` is `0.00` EGP (`40%` of `0.00` EGP).

---

#### FR-18: Payments above the single-payment limit or the daily limit are rejected with a clear reason (Priority: Must)

- As a customer, I want payments exceeding PayLink's single-payment or daily verification-level limits to be rejected with an explicit reason, so that my account stays within configured EGP spending bounds.
- Acceptance Criteria:
  1. Given a `User` initiates a payment below `5.00` EGP or above `10000.00` EGP (outside `LimitConfig` single-payment bounds of `5` EGP to `10,000` EGP), when limit validation runs, then the payment transitions from `Initiated` (`INITIATED`) to `Rejected` (`REJECTED`) with a rejection reason specifying the single-payment limit breach, and no `HOLD` `LedgerEntry` is created.
  2. Given a `User` with `verificationLevel` `BASIC` has `4800.00` EGP in non-rejected/non-failed/non-refunded payments today (UTC), when the `User` submits a payment of `300.00` EGP (total `5100.00` EGP > `5000.00` EGP daily limit), then `DailyLimitRule` rejects the payment (`Rejected` / `REJECTED`) with a daily limit reason for `BASIC` accounts.
  3. Given a `User` with `verificationLevel` `VERIFIED` has `25000.00` EGP in payments today (UTC), when the `User` submits a payment of `5000.00` EGP (total `30000.00` EGP <= `30000.00` EGP daily limit) within `5` EGP to `10,000` EGP, then `DailyLimitRule` passes and the payment advances to `FundsHeld` (`FUNDS_HELD`).

---

#### FR-19: More than 5 payments in 60 seconds blocks the account for 10 minutes (Priority: Should)

- As a support employee, I want accounts that exceed `5` payments within `60` seconds to be blocked for `10` minutes automatically by the velocity rule, so that rapid automated or abusive payment bursts are stopped.
- Acceptance Criteria:
  1. Given a `User` account already has `5` payment attempts recorded within a rolling `60`-second window (UTC), when a `6th` payment attempt arrives within that same `60`-second window, then `VelocityRule` triggers, the `6th` payment becomes `Rejected` (`REJECTED`), and the account is blocked for `10` minutes (`600` seconds).
  2. Given an account is within its `10`-minute (`600`-second) velocity block window, when a new payment is attempted, then `BlockedAccountRule` / `VelocityRule` rejects the payment (`Rejected` / `REJECTED`) with the remaining block condition and no `HOLD` `LedgerEntry` is written.
  3. Given `10` minutes (`600` seconds) have elapsed since the velocity block started and no new `> 5` in `60s` burst occurs, when a `User` initiates a valid payment within single and daily limits and available balance, then the payment is not blocked by the expired velocity block and moves to `FundsHeld` (`FUNDS_HELD`).

---

#### FR-20: A support employee can search a payment by reference and see its full history (Priority: Must)

- As a support employee, I want to look up any `Payment` by its `reference` and view its complete status history, ledger entries, and audit trail, so that I can investigate customer disputes and biller discrepancies accurately.
- Acceptance Criteria:
  1. Given a `Payment` exists with a known `reference`, when a `User` with `role` `SUPPORT` queries by that `reference`, then the system returns the `Payment` details (`reference`, `idempotencyKey`, current status, amounts in `Decimal` EGP) and all ordered `PaymentStatusHistory` entries recording each state transition and UTC timestamp.
  2. Given a `Payment` has progressed through `Initiated` (`INITIATED`), `FundsHeld` (`FUNDS_HELD`), `SentToBiller` (`SENT_TO_BILLER`), and `Completed` (`COMPLETED`), when the support employee views its full history, then the corresponding `LedgerEntry` records (`HOLD`, `CHARGE`, and `FEE_INCOME` or `COMMISSION` if applicable) and `AuditLog` entries are linked and visible.
  3. Given a `User` with `role` `SUPPORT` searches for a `reference` that does not exist in PayLink, when the lookup completes, then the system returns a not-found response with no `Payment` or `PaymentStatusHistory` records exposed.

---

#### FR-21: A support employee can block and unblock an account (Priority: Should)

- As a support employee, I want to block and unblock a customer or agent `User` account and record the reason in the audit log, so that compromised or policy-violating accounts can be restricted or restored cleanly.
- Acceptance Criteria:
  1. Given an active `User` account is not blocked, when a `User` with `role` `SUPPORT` blocks the account with a non-empty reason, then the account is marked blocked, an `AuditLog` record captures who, when (UTC), what, and why, and any subsequent payment attempt by that `User` is rejected (`Rejected` / `REJECTED`) by `BlockedAccountRule`.
  2. Given a `User` account is currently blocked by support, when a `User` with `role` `SUPPORT` unblocks the account with a reason, then the block is lifted, an `AuditLog` record captures the unblock action and reason, and a subsequent valid payment from that `User` can pass `BlockedAccountRule`.
  3. Given a `User` with `role` `CUSTOMER` or `AGENT` (not `SUPPORT` or `ADMIN`) attempts to block or unblock an account, when the request is processed, then the action is denied with an authorization error and no account block state changes.

---

#### FR-22: A customer receives an SMS and a push message on completion and on failure (Priority: Must)

- As a customer, I want to receive `SMS` and `PUSH` notifications when my bill payment is completed or fails, so that I know whether my bill was paid or my held funds were released.
- Acceptance Criteria:
  1. Given a `Payment` transitions to `Completed` (`COMPLETED`), when completion is recorded, then the system creates `Notification` records on channels `SMS` and `PUSH` for the customer with initial status `PENDING` and attempt count `0`.
  2. Given a `Payment` transitions from `SentToBiller` (`SENT_TO_BILLER`) to `Failed` (`FAILED`) and releases held funds (`HOLD_RELEASE`), when the failure is recorded, then the system creates `Notification` records on channels `SMS` and `PUSH` containing the failure reason so the customer is informed.
  3. Given a `Payment` is still in `FundsHeld` (`FUNDS_HELD`), `SentToBiller` (`SENT_TO_BILLER`), or `Unknown` (`UNKNOWN`) (including after a `10`-second biller timeout), when no `Completed` (`COMPLETED`) or `Failed` (`FAILED`) transition has occurred, then completion/failure notifications are not sent as final outcomes.

---

#### FR-23: Failed notifications are retried 3 times then marked undelivered (Priority: Should)

- As a support employee, I want failed `Notification` deliveries to be retried up to `3` times and then marked `UNDELIVERED` while keeping the underlying payment state unaffected, so that transient provider outages do not corrupt payment outcomes.
- Acceptance Criteria:
  1. Given a `Payment` reaches `Completed` (`COMPLETED`) and the `SMS` provider is down (`attemptCount` starts at `0`, status `PENDING`), when `3` delivery attempts fail, then the `Payment` remains `Completed` (`COMPLETED`) and the `SMS` `Notification` transitions to `UNDELIVERED` with attempt count `3`.
  2. Given a `Notification` on `SMS` or `EMAIL` fails on its `1st` attempt (`attemptCount` = `1`), when retry scheduling runs, then the `Notification` stays in `PENDING` (not `UNDELIVERED`) until up to `3` total attempts are exhausted.
  3. Given a `Notification` fails on attempt `1` or `2` and succeeds on a subsequent retry before reaching `3` failed attempts, when delivery succeeds, then its status becomes `SENT` and it is not marked `UNDELIVERED`.

---

#### FR-26: The system produces a daily reconciliation report from a settlement file (Priority: Should)

- As a support employee, I want the system to compare a biller's daily settlement file against PayLink's `Payment` records and produce a `ReconciliationReport` flagging all discrepancies, so that mismatched or missing payments can be reviewed.
- Acceptance Criteria:
  1. Given a biller provides a settlement file containing `SettlementRecord` lines for the day, when reconciliation runs against PayLink's `Payment` records, then the system generates a `ReconciliationReport` listing matched records and flagging any unmatched or status-mismatched items.
  2. Given a settlement file lists a payment reference that PayLink recorded as `Failed` (`FAILED`), when reconciliation processes the settlement file, then the discrepancy is flagged in the `ReconciliationReport` for support review rather than silently ignored.
  3. Given a `Payment` is in `Unknown` (`UNKNOWN`) and is absent from the biller's settlement file during reconciliation, when reconciliation completes, then the `Payment` transitions from `Unknown` (`UNKNOWN`) to `Failed` (`FAILED`) with a `PaymentStatusHistory` entry and `HOLD_RELEASE` returning held funds to available balance.

---

#### FR-27: A customer can request a refund of a completed payment; support approves it (Priority: Could)

- As a support employee, I want to review and approve a customer's refund request on a `Completed` payment so that funds are returned via a `REFUND` ledger entry and the payment becomes `Refunded`.
- Acceptance Criteria:
  1. Given a `Payment` is in `Completed` (`COMPLETED`) and a customer submits a refund request, when a `User` with `role` `SUPPORT` approves the refund request, then a `REFUND` `LedgerEntry` is recorded, the payment transitions to `Refunded` (`REFUNDED`) with a `PaymentStatusHistory` entry, and an `AuditLog` entry records who, when (UTC), what, and why.
  2. Given a `Payment` is currently in `Unknown` (`UNKNOWN`), when a refund is requested or evaluated before resolution, then the payment is not automatically refunded and does not transition to `Refunded` (`REFUNDED`).
  3. Given a `Payment` is already in a final state of `Refunded` (`REFUNDED`) or `Rejected` (`REJECTED`), when a duplicate refund approval is attempted, then the transition is rejected as an invalid state transition and no duplicate `REFUND` `LedgerEntry` is created.

---

#### FR-28: An admin can view daily totals: payments, fees earned, commissions paid, failures per biller (Priority: Could)

- As an admin, I want to view daily totals for payments, `FEE_INCOME` earned, `COMMISSION` paid, and failures per `Biller` for a given UTC date, so that I can monitor daily platform performance and financial totals.
- Acceptance Criteria:
  1. Given completed and failed payments exist for a target UTC date across billers (`ElectroCo`, `AquaCo`, `TopUpNet`, `NetCo`), when a `User` with `role` `ADMIN` requests the daily totals report for that date, then the response returns exact `Decimal` EGP totals for payments, `FEE_INCOME` earned, `COMMISSION` paid, and failure counts broken down per `Biller`.
  2. Given a UTC date has payments on `AquaCo` with `3` failures and `ElectroCo` with `0` failures, when the `ADMIN` views daily totals for that date, then the per-biller failure breakdown reports `3` for `AquaCo` and `0` for `ElectroCo`.
  3. Given a `User` with `role` `CUSTOMER`, `AGENT`, or `SUPPORT` (not `ADMIN`) requests the daily totals report, when the request is evaluated, then access is denied with an authorization error.

## 4. Non-functional requirements

## 5. Priorities

## 6. Ambiguities and decisions


1. **Question:** Do daily and max limits apply to `billAmount` only or `billAmount + serviceFee`?

* **Where it comes from:** Section 2.2 (steps 3–4) and Section 2.6 (limits).

* **Options considered:** Check `billAmount` only, or check `billAmount + serviceFee`.

* **Decision:** Check `billAmount + serviceFee` for daily and max limits, and check `billAmount` (min 5 EGP) for the minimum payment.

* **Reason:** Keeps total wallet spend inside the limit while still allowing small bills plus the fee.


---


2. **Question:** What should happen if someone reuses an `idempotencyKey` with a different amount or biller?

* **Where it comes from:** Section 2.7 (#1) and FR-10.

* **Options considered:** Return the old result anyway, or reject with `409 Conflict` if the request details differ.

* **Decision:** Reject with `409 Conflict` when the request details do not match.

* **Reason:** Stops accidental duplicate or wrong payments if a client reuses a key.


---


3. **Question:** Is `Failed -> Refunded` automatic or waiting for support approval?

* **Where it comes from:** Section 2.5 and FR-27.

* **Options considered:** Require support approval for all refunds, or release the hold automatically on `Failed`.

* **Decision:** Release the hold automatically (`HOLD_RELEASE`) when a payment becomes `Failed`; support approval is for `Completed` refunds (FR-27).

* **Reason:** Matches Section 2.5 and returns money right away when a biller refuses.


---


4. **Question:** When TopUpNet replies "accepted" first, is the payment `SentToBiller` or `Unknown`?

* **Where it comes from:** Section 2.4 and Section 2.5.

* **Options considered:** Set `Unknown` right away, or keep in `SentToBiller` until callback or timeout.

* **Decision:** Keep in `SentToBiller` on "accepted"; move to `Unknown` only if the call times out (>10s).

* **Reason:** Matches Section 2.5 where `SentToBiller` can move to `Completed` or `Failed`.


---
1. **FR-27 vs. Section 2.5 Payment Life Cycle (`Completed` -> `Refunded` vs. `Failed` -> `Refunded`):**
   - Discrepancy: FR-27 states *"A customer can request a refund of a completed payment; support approves it"*, and `glossary.md` defines `REFUND` as *"Returns funds from a completed charge after support approves a refund request (optional, FR-27)"*. However, Section 2.5's transition table only lists `Failed` -> `Refunded` (*"Hold released to the wallet"*) and states *"Completed, Rejected and Refunded are final"*.
   - Decision: In FR-27, I modeled support approval of a refund on a `Completed` payment creating a `REFUND` `LedgerEntry` and transitioning `Completed` -> `Refunded` (treating `Refunded` as final afterward).
2. **Daily Limit Calculation Scope:**
   - Discrepancy: Section 2.6 defines `5,000 EGP` basic and `30,000 EGP` verified daily limits and `5 EGP` to `10,000 EGP` single-payment limits, without stating whether the limit checks evaluate the bill amount, or the total including service fee.
   - Decision: In FR-18, I evaluated single/daily limits against the payment amount only.
3. **Biller Refund Protocol:** 
    - Discrepancy: It is not stated whether the refunds are paid for by PayLink or by the biller. The most logical assumption is it would be the biller, as that is who the payment is out to. But that raises yet another discrepancy, since it is PayLink support that approves or rejects refunds.
    - Decision: I assumed that the PayLink support acts as the first layer that handles funds still held within PayLink and to reject fraud requests. If the request is found to be legitimate (approved by support) then it is echoed to the relevant biller and handled by them.
