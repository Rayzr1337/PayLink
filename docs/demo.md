# PayLink API Demo

This walkthrough exercises the local Compose stack, real PostgreSQL persistence, and the mock billers. The `x-user-id` header identifies a database user for this coursework app; it is not production authentication.

## Start the stack and seed development data

```bash
docker compose up --build -d
docker compose run --rm --no-deps \
  --entrypoint npx migrate prisma db seed
curl -fsS http://localhost:3000/health
```

The seed command uses stable IDs and idempotent upserts. It adds development users and catalog data without resetting the database.

## Register and fund a customer wallet

```bash
curl -sS -X POST http://localhost:3000/users/register \
  -H 'Content-Type: application/json' \
  -d '{"fullName":"Demo Customer","phone":"01012345678","email":"demo@example.test"}'
```

Copy the returned `userId` into `CUSTOMER_ID`. Then add demo funds:

```bash
curl -sS -X POST http://localhost:3000/wallet/top-up \
  -H "x-user-id: $CUSTOMER_ID" \
  -H 'Idempotency-Key: demo-top-up-001' \
  -H 'Content-Type: application/json' \
  -d '{"amount":"100.00"}'
```

## Inquire, pay, and read the payment

List the seeded services and use the electricity service ID shown by the response:

```bash
curl -sS http://localhost:3000/billers
curl -sS http://localhost:3000/billers/00000000-0000-4000-8000-000000000021/services
```

The seeded electricity service ID is `00000000-0000-4000-8000-000000000031`; it requires a `meterNumber`. Inquire first; this does not create a payment:

```bash
curl -sS -X POST http://localhost:3000/payments/inquiry \
  -H "x-user-id: $CUSTOMER_ID" \
  -H 'Content-Type: application/json' \
  -d '{"serviceId":"00000000-0000-4000-8000-000000000031","customerInputs":{"meterNumber":"1234567890"}}'
```

Set `BILL_AMOUNT` to the exact returned `billAmount` string and use it in the payment request:

```bash
curl -i -X POST http://localhost:3000/payments \
  -H "x-user-id: $CUSTOMER_ID" \
  -H 'Idempotency-Key: demo-payment-001' \
  -H 'Content-Type: application/json' \
  -d "{\"serviceId\":\"00000000-0000-4000-8000-000000000031\",\"customerInputs\":{\"meterNumber\":\"1234567890\"},\"billAmount\":\"$BILL_AMOUNT\"}"
```

A new attempt returns `201`, including a newly created `REJECTED` payment; replaying the same key and request returns `200` with the original result. A reused key with different details returns `409`. Use the payment's returned `reference` for the owner lookup:

```bash
curl -sS "http://localhost:3000/payments/$REFERENCE" \
  -H "x-user-id: $CUSTOMER_ID"
```

For the support view, use the seeded Support identity `00000000-0000-4000-8000-000000000003`:

```bash
curl -sS "http://localhost:3000/support/payments/$REFERENCE" \
  -H 'x-user-id: 00000000-0000-4000-8000-000000000003'
```

Support details include ordered status history, payment ledger entries, and audit entries. Refund requests require an owned `COMPLETED` payment; approval is limited to Support/Admin.

## Optional RabbitMQ notification worker

Set `EVENT_BUS_DRIVER=rabbitmq` in `.env`, then start the optional worker profile:

```bash
docker compose --profile worker up --build -d
docker compose logs --tail=100 app worker
```

This runs the existing Notifications consumer with durable RabbitMQ queues. Reconciliation settlement events have no consumer; do not treat the worker as covering reconciliation.
