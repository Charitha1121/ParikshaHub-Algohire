# ParikshaHub

ParikshaHub is a scaled-down full-stack implementation of the Algohire Software Engineer take-home assessment. It covers application and payment reconciliation, deterministic allocation, admit-card generation, sheet ingestion, versioned scoring, result publication, notifications, and fail-safe scenario runners.

## Submission links

- Public repository: <https://github.com/Charitha1121/ParikshaHub-Algohire>
- Live deployment: **Not required by the updated email. Enter `Not deployed` or leave it blank in the form.**
- Walkthrough video: <https://www.loom.com/share/18ce9f3e41c34253b226a2a1e6bb1c0d>

| Document | Purpose |
|---|---|
| [Solution and decisions](docs/solution.md) | Derived requirements, trade-offs, architecture, scenarios, limitations, and AI-use disclosure |
| [OpenAPI specification](docs/openapi.yaml) | Public HTTP interface catalogue |
| [Event and queue catalogue](docs/events.md) | Event envelopes, producers, consumers, and retry/DLQ rules |
| [Operations guide](docs/operations.md) | Local deployment, scaling, recovery, monitoring, load testing, and cost assumptions |

## Architecture

- React 18 and Vite frontend
- Node.js, Express, and TypeScript services
- PostgreSQL databases owned independently by the registration, allocation, and scanning/scoring services
- Redis for queues and Redis Streams/AOF-backed work
- MinIO for S3-compatible local object storage
- Independent ingest, scoring, and admit-card workers
- Docker Compose for the complete local platform
- Simulated payment gateway and assessment fault scenarios

The services communicate through documented events and public interfaces. They do not read one another's databases.

## Prerequisites

- Docker Desktop or Docker Engine
- Docker Compose v2
- Node.js 20 or newer
- pnpm 9

Verify local tools:

```bash
docker --version
docker compose version
node --version
pnpm --version
```

## Start the complete platform

From a fresh clone:

```bash
pnpm install
docker compose up --build
```

Open:

- Demo UI: <http://localhost:5173>
- Registration and payments: <http://localhost:3001>
- Allocation: <http://localhost:3002>
- Scanning and scoring: <http://localhost:3003>
- Payment gateway simulator: <http://localhost:3010>
- MinIO console: <http://localhost:9001>
- PostgreSQL: `localhost:5433`, `5434`, and `5435`
- Redis: `localhost:6379`

Stop the platform:

```bash
docker compose down
```

Stop the platform and delete all demo data:

```bash
docker compose down -v
```

## Demo logins

The demo UI accepts any demo applicant or user ID and the shared password:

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

Example:

```bash
curl -X POST http://localhost:3001/auth/login \
  -H "content-type: application/json" \
  -d '{"userId":"CAND-001","role":"CANDIDATE","password":"assessment-demo"}'
```

## Build, tests, and smoke verification

Install dependencies:

```bash
pnpm install
```

Build every workspace package:

```bash
pnpm build
```

Run unit and invariant tests:

```bash
pnpm test
```

With Docker Compose running, seed demo data and run the health smoke test:

```bash
pnpm seed
pnpm smoke
```

The smoke test checks service health. The scenario runners verify end-to-end behavior and failure recovery.

## Scenario runner

```bash
# Payment callback reconciliation
pnpm scenario:p1

# Deterministic centre allocation
pnpm scenario:p2

# Ingestion, admit cards, and answer-key revision
pnpm scenario:p3-p5

# Extended notification and completion scenarios
pnpm scenario:completion

# Run every scenario sequentially
pnpm scenario:all
```

Repeat scenarios from a clean state:

```bash
docker compose down -v
docker compose up --build -d
pnpm seed
pnpm scenario:all
```

See [the solution status table](docs/solution.md#scenario-status) for implemented and partial coverage.

## Load testing

Run the scaled-down allocation benchmark:

```bash
pnpm load:test
```

This runner creates 2,000 applicants and reports elapsed time, throughput, and an allocation output hash. It is an in-process benchmark, not an HTTP load test. Real result-day HTTP measurements and scaling assumptions are recorded in [operations.md](docs/operations.md).

## Scaling and fault isolation

Scale independent worker types:

```bash
docker compose up --scale ingest-worker=3 -d
docker compose up --scale scoring-worker=3 -d
docker compose up --scale admitcard-worker=3 -d
```

Stop or restart one component:

```bash
docker compose ps
docker compose restart scoring-worker
docker compose stop scoring-worker
docker compose up -d scoring-worker
docker compose logs -f scoring-worker
```

Rebuild and restart one service:

```bash
docker compose up -d --build --no-deps registration-payments
```

PostgreSQL, Redis, and MinIO data persist in Docker Compose volumes during normal restarts. `docker compose down -v` removes those volumes.

## Submission form

The updated email supersedes the original live-deployment requirement:

- Public GitHub repository: required
- Resume PDF: required
- Walkthrough video: required, 3 minutes or less
- Live deployment: not required
- For the live-link field, enter `Not deployed` or leave it blank if permitted
- Full infrastructure hosting is not required

Before submitting:

1. Confirm the Loom link is public and viewable in a private browser.
2. Confirm the repository is public and contains no secrets or real personal data.
3. Confirm the Docker stack starts with `docker compose up --build`.
4. Run `pnpm test` and `pnpm scenario:all`.
5. Confirm the resume PDF is ready.
6. Do not push any commit after the deadline.
