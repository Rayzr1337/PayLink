## Prompt log

### Entry 1

* **Date:** 2026-11-22
* **Author:** David
* **Stage:** Requirements


* **Tool and model:** Gemini
* **Prompt:** Write user stories FR-8 to FR-15 for PayLink using `glossary.md`. Use Given/When/Then, write "available balance" and "held balance" instead of "balance", and write "biller" instead of "provider".


* **Summary of answer:** Wrote FR-8 to FR-15 with Given/When/Then acceptance criteria for inquiry, paying, idempotency, states, holds, timeouts, callbacks, and billers.


* **Verdict:** Fixed. The first answer still said "balance" in a couple of spots, used "provider" once, and let an `Unknown` payment refund without going through `Failed` first. I edited those parts to match the glossary and state rules.



### Entry 2

* **Date:** 2026-11-23
* **Author:** David
* **Stage:** Design


* **Tool and model:** Gemini
* **Prompt:** Make a Mermaid sequence diagram for paying a bill in PayLink using `glossary.md`, showing idempotency, fraud checks, hold, biller call, confirm, refuse, and 10s timeout.


* **Summary of answer:** Generated a Mermaid sequence diagram for paying a bill with branches for confirmation, refusal, and timeout.


* **Verdict:** Fixed. The first diagram had a Mermaid syntax error and called the biller before recording the hold. I fixed the syntax, put the hold before the biller call, and added `Failed -> Refunded`.