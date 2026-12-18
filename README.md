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

Docker-backed smoke verification requires Docker Desktop or an equivalent Docker Engine. This P0 environment currently has no Docker executable, so the local smoke check could not be run here.
