# PayLink

PayLink is a backend for paying utility bills (electricity, water, mobile, internet) from a digital wallet. Balances are computed from an insert-only ledger, payments follow a strict state machine, duplicate requests are idempotent, and each biller is integrated through its own adapter so new billers can be added without touching the rest of the system.

Year-work project. Stack: NestJS, Prisma, PostgreSQL, Docker, GitHub Actions.

## Run

Requires Docker.

```bash
git clone <repo-url>
cd paylink
docker compose up --build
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
npm run build
```

## Documentation

- [Requirements](docs/requirements.md)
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
