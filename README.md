# ParikshaHub

Scaled-down exam platform for the Algohire assessment.

## Run from a clean clone

```bash
docker compose up --build
```

Then open http://localhost:5173.

## P0 verification

```bash
docker compose up --build
pnpm install
pnpm test
pnpm seed
pnpm smoke
```

## P1 scenario

After the Compose stack is running:

```bash
pnpm scenario:p1
```

The P1 runner proves duplicate callbacks, callback/status disagreement, and late success reconciliation. The unit invariant suite is run by `pnpm test`.

## P2-P5 scenarios and load test

```bash
pnpm scenario:p2
pnpm scenario:p3-p5
pnpm scenario:all
pnpm scenario:completion
pnpm load:test
```

P6 uses a measured 2,000-applicant in-process allocation benchmark. Docker HTTP load results are not fabricated and must be recorded on Docker-enabled infrastructure.

Docker-backed smoke verification requires Docker Desktop or an equivalent Docker Engine. The complete stack, live smoke check, and P1-P5 scenarios pass in the verified Docker environment.
