# Hard-Case Evidence

This inventory records named tests and their evidence locations. The original assignment PDFs and `docs/phase-2-plan.md` are not present in this checkout, so this is not presented as a reconstructed rubric. No named repository evidence for hard case 7 was found.

| Case | Evidence | What the test demonstrates |
| :--- | :--- | :--- |
| 1 | `test/payments-persistence.int-spec.ts` — `full PaymentService flow: hard case 1 - same idempotency key via Promise.all` | Concurrent identical payment requests resolve idempotently and do not duplicate money effects. |
| 2 | `src/modules/biller-integration/biller-integration.integration.spec.ts` — `Hard case #2`; `src/modules/biller-integration/application/biller-gateway.service.spec.ts` — `Hard case #2 & NFR-3` | A delayed ElectroCo call times out without preventing another biller from succeeding. |
| 3 | `src/modules/biller-integration/biller-integration.integration.spec.ts` — `Hard case #3`; `src/modules/biller-integration/application/biller-gateway.service.spec.ts` — `Hard case #3` | AquaCo overpayment and injected server errors map to a refused result with a useful reason. |
| 4 | `test/integration/wallet-operations.integration.spec.ts` — `HARD CASE 4` | Two concurrent holds against one wallet allow only the hold supported by available funds. |
| 5 | `src/modules/notifications/application/notification.service.spec.ts` — `HARD CASE 5` | A failed notification is retried up to the configured total attempts, ends `UNDELIVERED`, and does not change payment state. |
| 6 | `src/modules/biller-integration/biller-integration.integration.spec.ts` — `Hard case #6`; `test/payments-persistence.int-spec.ts` — duplicate callback integration case | Duplicate TopUpNet callback delivery reaches the real PaymentResultPort and applies payment effects once. |
| 7 | `src/modules/reconciliation/domain/reconcile-settlement.spec.ts` and `src/modules/reconciliation/application/reconciliation.service.spec.ts` — `Hard Case 7: settlement PAID but payment FAILED` | A PAID settlement row matching a FAILED payment creates a reconciliation difference and does not apply a biller result. Both suites passed in the focused run (11 tests total across the two suites). |
| 8 | `src/modules/biller-integration/domain/biller-adapter.factory.spec.ts` — `Hard case #8` | A new biller adapter can be registered without changing existing adapters. |

Other related database evidence lives in `test/payments-persistence.int-spec.ts` and `test/reconciliation-app.int-spec.ts`. Run `npm run test:int` against the documented PostgreSQL setup to execute those tests.
