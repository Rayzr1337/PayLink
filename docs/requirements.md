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