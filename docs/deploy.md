# Deploy and Rollback

## Pipeline

`.github/workflows/ci.yml` has two jobs:

1. **`build-test`** runs on every push and pull request against `main`. It installs dependencies (app and `mock-billers`), generates the Prisma client, migrates and seeds a PostgreSQL service container, runs lint, runs unit tests with coverage, runs the database integration suite (`npm run test:int`), enforces the **70% line coverage gate on `src/modules/*/domain/**`**, runs the `mock-billers` tests, runs e2e tests, builds the app, and builds the three Docker images:
   - `paylink-app:ci` (`Dockerfile`, production stage)
   - `paylink-migrate:ci` (`Dockerfile`, `migrate` stage: Prisma schema/migrations plus the Prisma CLI)
   - `paylink-mock-billers:ci` (`mock-billers/Dockerfile`)
2. **`deploy`** runs **only on `main`** (`github.event_name == 'push' && github.ref == 'refs/heads/main'`) and only after `build-test` passes. It runs on a self-hosted runner labelled `self-hosted` and `linux` (a team laptop or VM with Docker Engine and Docker Compose v2 installed, plus `git`, `curl`, and the GitHub Actions runner service).

### Deploy job steps

```text
scripts/tag-previous-images.sh   # tag existing paylink-app:latest etc. as :previous
docker compose up -d --build     # build/start db, run migrate, start mock-billers + app
scripts/wait-for-health.sh       # poll http://localhost:3000/health (30 x 2s)
scripts/rollback.sh              # if deploy or /health fails after tagging
```

`docker-compose.yml` gives the services fixed image names (`paylink-app:latest`, `paylink-migrate:latest`, `paylink-mock-billers:latest`) so the deploy job can tag the last healthy images as `:previous` before rebuilding. The one-shot `migrate` service runs `prisma migrate deploy` against Compose PostgreSQL before `app` starts; `app` waits for `migrate` to complete successfully (`service_completed_successfully`) and for `mock-billers` to be healthy. Migrations are forward-only: rollback restores previous app/migrate/mock images, not the schema.

The optional `worker` Compose service reuses `paylink-app:latest` and runs `dist/src/worker.js` under the `worker` profile. It is intentionally not part of the default deploy: the default in-process bus delivers notifications inside the app. To run the worker, configure `EVENT_BUS_DRIVER=rabbitmq` for the app, then start with `docker compose --profile worker up -d --build`; the worker itself requires RabbitMQ. It hosts only the existing Notifications consumer. Reconciliation has no settlement-event consumer and is not considered worker-complete.

The `migrate` image includes the generated Prisma client and TypeScript config so the idempotent seed can be run manually after startup with `docker compose run --rm --no-deps --entrypoint npx migrate prisma db seed`. No seed runs automatically in deployment.

The health check expects HTTP `200` with `{"status":"ok"}` from `/health`. If it fails after all attempts, the job fails. The rollback step runs on any failure after the images were tagged (`failure() && steps.tag.outcome == 'success'`), including `docker compose up -d --build` failing or exiting non-zero during migration/build and `/health` failing; it restores the `:previous` images and recreates containers with `docker compose up -d --no-build`. On a first-ever deploy there are no `:previous` images, so nothing can be restored; the job still fails and the logs say so.

### Runner setup checklist

- Install Docker Engine and Docker Compose v2 (recent v2 with `depends_on` `service_completed_successfully` support); confirm `docker compose version` works as the runner user (add the user to the `docker` group or use a root runner).
- Install the GitHub Actions self-hosted runner in the repository settings, labelled `self-hosted` (the OS label `linux` is added automatically).
- Keep the runner machine running; it holds the local `pgdata` Docker volume. Back up that volume before rebuilding the host.
- Make sure port 3000 is free (or change the host port in Compose). The health check URL can be overridden with `HEALTH_URL`.

## Manual rollback

If a deploy on `main` is unhealthy, run the same rollback the workflow runs:

```bash
# Restores :previous -> :latest for paylink-app, paylink-migrate, paylink-mock-billers
bash scripts/rollback.sh
```

Or do the manual steps directly from the repository root:

```bash
docker tag paylink-app:previous paylink-app:latest
docker tag paylink-migrate:previous paylink-migrate:latest
docker tag paylink-mock-billers:previous paylink-mock-billers:latest

docker compose up -d --no-build
curl -fsS http://localhost:3000/health
# expected: {"status":"ok"}
```

Notes:

- Rollback restores the previous Docker images, not the database schema. If the failed release included a migration, review the migration before rolling back; Prisma migrations in this project are applied during CI and schema rollback may require a forward fix or restoring the database backup. Keep financial data (`pgdata`/PostgreSQL backups) safe.
- After a successful rollback, also revert or fix the offending commit on `main` so the next deploy does not reintroduce it.
- ElectroCo v2 can be rolled back by configuration alone without redeploying images: set `ELECTROCO_API_VERSION=v1` in `.env` and run `docker compose up -d`.
- Run `docker compose ps` and `docker compose logs --tail=100 app` to check container state and startup errors after any manual rollback.

## Deployment comparison (one page)

Assumptions: a small team (about 4 developers), one PostgreSQL database, app + mock-billers + one-shot migrate containers (and a future worker), modest demo traffic. Costs are indicative monthly USD for a small always-on setup; check current provider pricing.

| | Local (Docker Compose on a laptop / self-hosted runner) | Single virtual machine (e.g. small cloud VM + Docker Compose) | Managed container service (e.g. AWS ECS/Fargate or Azure Container Apps) |
| :--- | :--- | :--- | :--- |
| **Cost** | Lowest cash cost: ~$0 extra if a team laptop already exists; only electricity and team time. A dedicated runner adds hardware cost. | Low and predictable: ~$12–$30/month for a 2 vCPU / 4 GB VM + disk; ~$15–$30/month more if using managed PostgreSQL. Backups and patching are on you. | Highest and usage-based: ~$30–$120+/month for 2 small tasks, load balancer, logs, and managed PostgreSQL (~$15–$60/month); data transfer and log ingestion add variable cost. Scale-to-zero options reduce demo cost but add cold starts. |
| **Scaling** | None in practice: one machine and one Compose stack; vertical scaling limited by the laptop; no redundancy. Good enough for development, demo, and CI. | Vertical scaling is easy (resize VM); horizontal scaling requires a load balancer and careful Compose/reverse-proxy setup, and one database host remains the bottleneck. | Built in: increase task count/CPU/memory, rolling deployments, autoscaling rules, health-check integration, and managed database scaling/replication. |
| **Risk** | Highest operational risk: laptop sleep/reboot/network loss, disk or volume loss, single runner and single database without backups. Low security exposure if it stays on a private network. | Medium: single VM is a single point of failure; you own OS updates, firewall/security groups, TLS, backups, Docker upgrades, and Postgres maintenance. Easier to expose publicly safely than a laptop if configured well. | Lowest operational risk for the app tier (managed patching, health checks, rolling updates, multi-AZ options), but highest configuration/IAM/vendor-lock-in risk and the most complex cost controls. Secrets management is stronger if configured correctly. |
| **Best fit** | Course demo, local development, self-hosted runner deploy pipeline (the required Phase 2 setup). | A persistent public demo with a small budget and a team comfortable administering a server. | Production with paying customers, on-call expectations, and a team that can own cloud infrastructure. |

**Recommendation for PayLink Phase 2:** keep the required local Compose deployment on the self-hosted runner for the demo and pipeline evidence, because it matches the course constraints and makes the rollback drill easy to show. For a real launch, move to the managed container service and a managed PostgreSQL instance, using the same Docker images, ports, `/health` contract, and one-shot migration step already built here. The VM is the middle ground when a public URL is needed quickly with minimal cloud setup; whichever target is chosen, keep database backups and the rollback procedure above as a release requirement.
