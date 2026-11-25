| Date | Author | Stage | Tool and model | Prompt | Summary of answer | Verdict (accepted, fixed, rejected) and why |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-11-24 | Abdulrahman | Design | Gemini | Attached PayLink brief & glossary. Requested PlantUML sequence diagrams for "Refund a Failed Payment" (Failed -> Refunded hold release, noting Unknown is never auto-refunded). | Generated PlantUML sequence diagram with alt/opt/loop blocks, exact glossary states, and ledger entries, but routed Completed payment refunds (FR-27) via a placeholder instead of showing the biller refund flow. | Fixed: the initial refund sequence diagram did not include the proper sequence for refunding a completed payment (where no hold exists and PayLink must coordinate refund resolution with the biller before crediting REFUND); prompted a follow-up to add the full Completed -> Refunded biller interaction.
| 2026-11-24 | Abdulrahman | Requirements | Gemini | Act as a senior backend requirements analyst using the PayLink brief and glossary to write testable user stories for FR-16–FR-23 and FR-26–FR-28 with exact terminology, Given/When/Then acceptance criteria including failure/edge cases where applicable. | Generated 11 user stories covering FR-16–FR-23 and FR-26–FR-28 with exact glossary terminology, and concrete Given/When/Then acceptance criteria. | Accepted: All stories met every constraint, used exact glossary terms and brief thresholds, and logged contradictions accurately with nothing to change. |
| 2026-11-24 | Abdulrahman | Design | Gemini | Attached PayLink brief & glossary. Asked for a raw PlantUML Use-Case Diagram covering Customer, Agent, Support, Admin, and external billers/systems mapped to FR-1–FR-28 with justified include/extend relationships and a list of ambiguities/assumptions. | Generated the PlantUML Use-Case diagram mapping all primary/external actors and FR-1–FR-28 use cases. | Accepted: no issues; met all constraints and mapped the required actors, billers, and functional requirements accurately. |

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
