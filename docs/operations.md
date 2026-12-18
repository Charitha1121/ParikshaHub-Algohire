# Operations

## Start

```bash
docker compose up --build
docker compose up --scale scoring-worker=3
```

## Verify

```bash
pnpm test
pnpm seed
pnpm smoke
```

## P0 data scale

The configured target is 2,000 applicants, 20 centres, and 3 shifts. Redis AOF and PostgreSQL volumes persist local state.

## Ports

- Web: 5173
- Registration: 3001
- Allocation: 3002
- Scanning/scoring: 3003
- Payment simulator: 3010
- Redis: 6379
- MinIO: 9000/9001
