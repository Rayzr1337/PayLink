# PayLink

PayLink is a backend for paying utility bills (electricity, water, mobile, internet) from a digital wallet. Balances are computed from an insert-only ledger, payments follow a strict state machine, duplicate requests are idempotent, and each biller is integrated through its own adapter so new billers can be added without touching the rest of the system.

Year-work project. Stack: NestJS, Prisma, PostgreSQL, Docker, GitHub Actions.

## Run

Requires Docker.

```bash
git clone <repo-url>
cd paylink
docker compose up --build -d

# Add the deterministic development users, wallets, billers, services and fees.
docker compose run --rm --no-deps \
  --entrypoint npx migrate prisma db seed
```

Check it is running:

```bash
curl localhost:3000/health
```

Expected response: `{"status":"ok"}`. Optional: copy `.env.example` to `.env` to change the database credentials.

## Develop

Requires Node 24.9 or newer.

```bash
npm ci
npm run lint
npm test
npm run test:int
npm run build
```

`npm run test:int` requires `TEST_DATABASE_URL` to point to a dedicated PostgreSQL test database; the integration suite clears and recreates test records. Do not point it at development or production data. Create a test database once (the command refuses to overwrite an existing database), migrate it, then run the suite:

```bash
docker compose exec -T db sh -c 'createdb -U "$POSTGRES_USER" paylink_test'
export TEST_DATABASE_URL='postgresql://paylink:change-me@localhost:5432/paylink_test?schema=public'
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
npm run test:int
```

Set `TEST_DATABASE_URL` in `.env` to the same test database; adjust the example credentials to match your Compose configuration. `.env.example` shows the default Compose connection format. The Compose seed command is idempotent and does not reset or delete existing data.

An optional notification worker can be enabled with RabbitMQ by setting `EVENT_BUS_DRIVER=rabbitmq` in `.env`, then running:

```bash
docker compose --profile worker up --build -d
```

The worker consumes notification events only. Reconciliation currently publishes settlement events but has no consumer.

## Documentation

- [Requirements](docs/requirements.md)
- [Demo guide](docs/demo.md)
- [Release report](docs/final-report.md)
- [Hard-case evidence](docs/hard-cases.md)
- [Glossary](docs/glossary.md)
- [Design diagrams](docs/design/)
- [Prompt log](docs/prompt-log.md)

## Team

| Name | Student ID | GitHub |
|---|---|---|
| Eyad Ahmed | 20242061 | [@Rayzr1337](https://github.com/Rayzr1337) |
| Rana Ahmed | 20240194 | [@mayu21i](https://github.com/mayu21i) |
| David Mofreh | 20240182 | [@davee471](https://github.com/davee471) |
| Abdulrahman Sameh | 20240301 | [@arsameh](https://github.com/arsameh) |
