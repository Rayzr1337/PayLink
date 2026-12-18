# Change Request: ElectroCo API v2

Status: Separate PR on `feat/electroco-v2` (based on the v1 integration branch, so it can be merged only after the v1 biller integration is merged).

## Summary of the v2 announcement

ElectroCo is moving from API v1 to API v2. The endpoints keep the same jobs (`inquiry`, `pay`, payment status query), but the contract changes:

- Field names become `snake_case`: `meter_no`, `amount_due_piasters`, `customer_name`, `payment_ref`, `amount_piasters`, `receipt_id`.
- Amounts move from EGP decimal strings to integer piasters (`100 piasters = 1 EGP`). PayLink still stores and calculates every amount as `Money` in EGP decimals; conversion happens only at the ElectroCo adapter boundary.
- Every request, including the GET status query, carries an `X-Signature` header containing the lowercase hex HMAC-SHA256 of the raw request body using the shared secret. The mock rejects a missing or wrong signature with `401`.

## What changed in PayLink

- `mock-billers/src/routes/electroco.ts`: added `/electroco/v2/inquiry`, `/electroco/v2/pay`, and `GET /electroco/v2/payments/:reference`, plus raw-body HMAC-SHA256 verification middleware that returns `401` for missing/invalid `X-Signature`.
- `mock-billers/src/index.ts`, `mock-billers/src/state.ts`: wire `ELECTROCO_V2_SECRET`; long injected delays no longer keep the mock process alive after the client times out.
- `src/modules/biller-integration/infrastructure/electroco/electroco-v2.adapter.ts`: new v2 adapter implementing `BillerAdapter`; converts EGP `Money` to integer piasters and back, maps the renamed fields, and signs every request. It shares the injected `BillerHttpClient` and its timeout isolation with v1.
- `src/modules/biller-integration/infrastructure/electroco/electroco.adapter.ts`: version switch selected by `ELECTROCO_API_VERSION` (defaults to `v1`; `v2` delegates to `ElectroCoV2Adapter`).
- `src/modules/biller-integration/infrastructure/electroco/electroco-v2.spec.ts`: v2 unit and mock integration tests.
- Configuration: `ELECTROCO_API_VERSION` and `ELECTROCO_V2_SECRET` (read by `src/shared/config/biller.config.ts`, added to `.env.example` and `docker-compose.yml`). No other module was modified.

Rollback is configuration-only: set `ELECTROCO_API_VERSION=v1` (or redeploy the previous images) and ElectroCo traffic goes back to `/electroco/v1` with no code change.

## Files changed

Actual change-request scope (v1 integration base -> v2 branch):

```
$ git diff --stat feat/biller-integration...feat/electroco-v2
 .env.example                                       |   2 +
 docker-compose.yml                                 |   3 +
 docs/change-request-electroco-v2.md                | 145 +++++++++++++++++++++
 docs/process-log.md                                |   8 ++
 docs/prompt-log.md                                 |   2 +
 mock-billers/src/index.ts                          |   1 +
 mock-billers/src/routes/electroco.ts               | 113 +++++++++++++++-
 mock-billers/src/state.ts                          |   4 +-
 .../electroco/electroco-v2.adapter.ts              | 133 ++++++++++++++++++
 .../electroco/electroco-v2.spec.ts                 | 148 +++++++++++++++++++++
 .../infrastructure/electroco/electroco.adapter.ts  |  29 +++-
 11 files changed, 585 insertions(+), 3 deletions(-)
```

Requested command `git diff --stat main...feat/electroco-v2`: local `main` now matches `origin/main` (`1fe08c2`, Payments core PR #11) but still does not contain the unmerged v1 branch (`feat/mock-billers`, `ci/pipeline`, `feat/biller-integration`), so the merge-base remains `b0b3839`. Once the v1 PR is merged, `main` is the same base as `feat/biller-integration` and the command above is the `main...feat/electroco-v2` result; the literal run before that merge is shown below for completeness, and every extra file in it comes from the v1 stack, not from this change request.

```
$ git diff --stat main...feat/electroco-v2
 .env.example                                       |   4 +
 .github/workflows/ci.yml                           |  81 +-
 Dockerfile.worker                                  |  17 +
 docker-compose.yml                                 |  20 +
 docs/change-request-electroco-v2.md                | 145 +++++++++++++++++++++
 docs/process-log.md                                |   8 ++
 docs/prompt-log.md                                 |   2 +
 jest.config.ts                                     |   7 +
 mock-billers/.dockerignore                         |   4 +
 mock-billers/.gitignore                            |   3 +
 mock-billers/Dockerfile                            |  19 +
 mock-billers/package-lock.json                     | 993 +++++++++++++++++++++
 mock-billers/package.json                          |  22 +
 mock-billers/src/app.ts                            |  33 +
 mock-billers/src/index.ts                          |  24 +
 mock-billers/src/routes/aquaco.ts                  | 143 +++
 mock-billers/src/routes/control.ts                 |  91 ++
 mock-billers/src/routes/electroco.ts               | 193 ++++
 mock-billers/src/routes/topupnet.ts                |  95 ++
 mock-billers/src/state.ts                          | 153 ++++
 mock-billers/test/mock-billers.spec.ts             | 229 +++++
 mock-billers/tsconfig.json                         |  14 +
 mock-billers/tsconfig.test.json                    |   7 +
 src/app.module.ts                                  |   3 +-
 .../api/callbacks.controller.spec.ts               | 129 +++
 .../biller-integration/api/callbacks.controller.ts |  78 ++
 .../application/biller-gateway.service.spec.ts     | 242 +++++
 .../application/biller-gateway.service.ts          | 106 +++
 .../application/scheduler.port.ts                  |   5 +
 .../application/unknown-retry.service.ts           |  88 ++
 .../biller-integration.integration.spec.ts         | 204 +++++
 .../biller-integration.module.ts                   |  44 +
 .../domain/biller-adapter.factory.spec.ts          |  76 ++
 .../domain/biller-adapter.factory.ts               |  38 +
 .../domain/biller-adapter.interface.ts             |  63 ++
 .../domain/query-status.command.spec.ts            | 143 +++
 .../domain/query-status.command.ts                 |  35 +
 .../infrastructure/aquaco/aquaco.adapter.ts        | 115 +++
 .../electroco/electroco-v2.adapter.ts              | 133 ++++
 .../infrastructure/electroco/electroco-v2.spec.ts  | 148 +++
 .../infrastructure/electroco/electroco.adapter.ts  | 118 +++
 .../infrastructure/fetch-biller-http-client.ts     |  46 ++
 .../infrastructure/timeout-scheduler.ts            |  28 +
 .../infrastructure/topupnet/topupnet.adapter.ts    |  73 ++
 src/shared/config/biller.config.ts                 |  40 +
 test/app.e2e-spec.ts                               |   8 +-
 46 files changed, 4257 insertions(+), 13 deletions(-)
```

## Proof that no other module was touched

```
$ git diff --name-only feat/biller-integration...feat/electroco-v2 \
    -- src/modules ':!src/modules/biller-integration/infrastructure/electroco'
(no output)
```

And when excluding the ElectroCo adapter folder, mock billers, configuration, and documentation, the change-request branch is empty:

```
$ git diff --name-only feat/biller-integration...feat/electroco-v2 \
    -- ':!mock-billers' ':!.env.example' ':!docker-compose.yml' \
       ':!src/modules/biller-integration/infrastructure/electroco' ':!docs'
(no output)
```

The fee, payments, fraud, accounts/wallet, notifications, reconciliation, audit, and catalog modules are all untouched.

## Passing v2 tests

TDD commits on `feat/electroco-v2`:

1. `e5333a7` `test: failing tests for ElectroCo v2 piasters, snake_case, HMAC signature, and version switch (red)` (fails because the v2 adapter does not exist yet)
2. `fc9b569` `feat: implement ElectroCo v2 mock, piasters mapping, HMAC signing, and version switch (green)`
3. `b768fad` `refactor: centralize signed ElectroCo v2 request helper`

Run after the refactor commit:

```
$ npm test -- --runInBand src/modules/biller-integration/infrastructure/electroco/electroco-v2.spec.ts
Test Suites: 1 passed, 1 total
Tests:       5 passed, 5 total

$ npm --prefix mock-billers test
tests 4
pass 4
fail 0
```

What the v2 tests cover:

- `Money` EGP decimal <-> integer piasters conversion without floats (including negative and non-integer guards).
- Signed `inquiry`, `pay`, and `queryStatus` against the v2 mock.
- Missing `X-Signature` returns `401`; a signature made with the wrong secret returns `401`.
- `ElectroCoAdapter` switches to `/electroco/v2` when configured with `ELECTROCO_API_VERSION=v2` (and stays on v1 by default).
- Refusal mode maps to `REFUSED` with a reason, and an unknown payment status maps to `NOT_FOUND`.

`npm run lint`, `npm run build`, and the full Jest suite (`npm test -- --runInBand`) pass on the branch.
