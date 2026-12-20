# ParikshaHub

ParikshaHub is a scaled-down full-stack implementation of the Algohire Software Engineer take-home assessment. It demonstrates application/payment reconciliation, deterministic allocation, admit-card generation, sheet ingestion, versioned scoring, publication, notifications, and fail-safe scenario runners.

> Submission status: implementation and local Docker verification are available. A public deployment URL and walkthrough video are not yet present in this repository and must be added before submission.

## Repository links

- Repository: <https://github.com/Charitha1121/ParikshaHub-Algohire>
- Live deployment: **Not yet deployed**
- Walkthrough video: **Not yet recorded**

| Document | Purpose |
|---|---|
| [Solution and decisions](docs/solution.md) | Derived requirements, architecture, trade-offs, scenarios, limitations, and AI-use disclosure |
| [OpenAPI specification](docs/openapi.yaml) | Public HTTP interface catalogue |
| [Event and queue catalogue](docs/events.md) | Event envelopes, producers, consumers, and retry/DLQ rules |
| [Operations guide](docs/operations.md) | Deployment, scaling, recovery, monitoring, load, and cost considerations |

## Architecture at a glance

- React + Vite demo UI
- Node.js + Express + TypeScript services
- PostgreSQL with a separate database per owning service
- Redis Streams/AOF-backed work and queues
- MinIO S3-compatible object storage
- Payment, SMS/WhatsApp, and department behavior exposed through simulators/APIs
- Independent ingest, scoring, and admit-card workers
- Docker Compose for the complete local platform

The implementation deliberately keeps services independent: registration/payments, allocation, and scanning/scoring own separate databases and communicate through documented events or HTTP public interfaces.

## Prerequisites

- Docker Desktop or Docker Engine with Docker Compose v2
- `pnpm` 9 (for tests and scenario runners)
- Node.js 20 or newer

Verify Docker and pnpm:

```bash
docker --version
docker compose version
node --version
pnpm --version
```

## One-command local startup

From a fresh clone:

```bash
pnpm install
docker compose up --build
```

Open:

- Demo UI: <http://localhost:5173>
- Registration/payments: <http://localhost:3001>
- Allocation: <http://localhost:3002>
- Scanning/scoring: <http://localhost:3003>
- Payment gateway simulator: <http://localhost:3010>
- MinIO console: <http://localhost:9001>
- Redis: `localhost:6379`
- PostgreSQL: `localhost:5433`, `5434`, and `5435`

Stop the stack:

```bash
docker compose down
```

Stop it and delete all local demo data:

```bash
docker compose down -v
```

## Demo logins

The demo UI and login API use role-based demo accounts. Sign in with any supported role, any demo applicant/user ID, and this password:

```text
assessment-demo
```

Supported roles:

- `CANDIDATE`
- `ADMIN`
- `EXAM_CONTROLLER`
- `FINANCE`
- `SCANNING_OPERATOR`
- `REVIEWER`
- `DEPARTMENT`

Example login:

```bash
curl -X POST http://localhost:3001/auth/login \
  -H "content-type: application/json" \
  -d '{"userId":"CAND-001","role":"CANDIDATE","password":"assessment-demo"}'
```

For a public deployment, replace the demo credentials before exposing it beyond this assessment environment.

## Build, test, and smoke verification

Install dependencies once:

```bash
pnpm install
```

Compile/build all workspace packages:

```bash
pnpm build
```

Run the unit and invariant tests:

```bash
pnpm test
```

With Docker Compose running, seed and smoke-test the demo services:

```bash
pnpm seed
pnpm smoke
```

The health smoke check verifies the registration, allocation, and scanning/scoring APIs. It does not replace the scenario suite.

## Scenario runner

All runners require the Compose stack to be running unless a runner is explicitly marked in-process.

```bash
# Payment callback reconciliation and late success
pnpm scenario:p1

# Deterministic allocation
pnpm scenario:p2

# Ingestion, admit cards, and answer-key revision
pnpm scenario:p3-p5

# Extended notification/publication/completion scenarios
pnpm scenario:completion

# Run every scenario runner sequentially
pnpm scenario:all
```

The runner output reports pass/fail and invariant evidence. Runs should use seeded demo data and repeat from a clean stack/seed for a reproducible baseline:

```bash
docker compose down -v
docker compose up --build -d
pnpm seed
pnpm scenario:all
```

Use [the solution status table](docs/solution.md#scenario-status) rather than relying on this README as a complete pass/fail claim.

## Load testing

The allocation load runner is a 2,000-applicant in-process benchmark:

```bash
pnpm load:test
```

For Docker/HTTP pressure testing and more complete result-lookup measurements, deploy Docker on an instrumented host and record latency, throughput, Redis/PostgreSQL CPU, queue depth, and failure thresholds in [the operations guide](docs/operations.md). Do not present the in-process benchmark as an HTTP load test.

## Scale workers

Scale independent worker types horizontally:

```bash
docker compose up --scale ingest-worker=3 -d
docker compose up --scale scoring-worker=3 -d
docker compose up --scale admitcard-worker=3 -d
```

To stop or restart one component without rebuilding the rest:

```bash
docker compose restart scoring-worker
docker compose stop scoring-worker
docker compose up -d scoring-worker
docker compose logs -f scoring-worker
```

Rebuild and restart one service only:

```bash
docker compose up -d --build --no-deps registration-payments
```

## Fault isolation and recovery

Example component checks:

```bash
docker compose ps
docker compose logs --tail=200 <service-name>
docker compose restart <service-name>
docker compose up -d --scale scoring-worker=3 scoring-worker
```

PostgreSQL, Redis AOF, and MinIO data are backed by Compose volumes. A normal restart preserves demo state; `docker compose down -v` removes it.

## Submission checklist

The take-home requires all of the following:

- [x] Public source repository
- [x] README with setup, tests, scenarios, scaling, credentials, and document index
- [x] Solution document
- [x] OpenAPI and event documentation
- [x] Operations document
- [ ] Public live URL with demo data and login for every role
- [ ] Public 3-minute-or-less walkthrough video
- [ ] Repository and live links tested in a private/incognito browser
- [ ] Final commit made before the submission deadline

The PDF specifies a <3-minute walkthrough that demonstrates the architecture and candidate journey through events/queues, then a live scenario 4 or 11 with a worker kill and invariants holding. It does not require a live code-editing session during the initial submission. A live modification is for the follow-up conversation.

## Known submission gaps

Before submitting, verify and complete:

1. Deploy the full stack or a reviewer-safe public demo.
2. Record and link the walkthrough video with Google Drive or Loom view access.
3. Confirm every demo role can log in on the public deployment.
4. Add public URLs to this README and the submission form.
5. Complete every scenario marked partial in the solution document.
6. Verify the public repository contains no secrets or real personal data.
7. Do not push any commit after the deadline.

## Deploy with Render

The repository includes [render.yaml](render.yaml) for a Render Blueprint deployment.

### Render resources

The Blueprint creates:

- Three Render PostgreSQL databases
- One Render Redis/Key Value instance
- Three API web services
- One payment-gateway web service
- Three background workers
- The React static site

### Required external object storage

Render does not provide the repository's S3-compatible MinIO service. Create an external S3-compatible bucket before deploying. AWS S3 or another S3-compatible provider is suitable.

Set these environment variables on the scanning service and admit-card worker:

```text
S3_ENDPOINT=https://s3-compatible-endpoint.example.com
MINIO_ROOT_USER=<S3 access key>
MINIO_ROOT_PASSWORD=<S3 secret key>
```

For AWS S3, use the AWS region endpoint that matches the bucket, for example `https://s3.us-east-1.amazonaws.com`.

Set these environment variables on the registration service after the payment gateway service has been deployed:

```text
PAYMENT_GATEWAY_URL=https://parikshahub-payment-gateway.onrender.com
```

Set these environment variables on the static web service after each API receives a public Render URL:

```text
VITE_REGISTRATION_URL=https://parikshahub-registration.onrender.com
VITE_ALLOCATION_URL=https://parikshahub-allocation.onrender.com
VITE_SCANNING_URL=https://parikshahub-scanning.onrender.com
```

Render's static-site build reads `VITE_*` values at build time. Redeploy the static site after changing these values.

### Create the Blueprint

1. Push the repository to GitHub.
2. Open Render and select **Blueprints**.
3. Choose **New Blueprint** and connect this public repository.
4. Use [render.yaml](render.yaml) as the Blueprint specification.
5. Enter the external S3 and API URL values where Render asks for `sync: false` variables.
6. Start the Blueprint and wait for PostgreSQL and Redis to become available.
7. Open the static web service URL.

The API Dockerfiles run the SQL migrations automatically before starting. PostgreSQL SSL is enabled through `PGSSL=require`.

Render free-tier databases and services may sleep or be deleted according to Render's current plan limits. Use paid persistent plans for a stable public assessment deployment.
