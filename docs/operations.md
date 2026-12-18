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
pnpm scenario:all
pnpm load:test
```

## P0 data scale

The configured target is 2,000 applicants, 20 centres, and 3 shifts. Redis AOF and PostgreSQL volumes persist local state.

## P6 measured allocation load test

Local benchmark on 2026-12-18:

- Applicants: 2,000
- Centres: 20
- Shifts: 3
- Allocated: 2,000
- Final rerun allocation time: 113.10 ms
- Final rerun pure throughput: 17,683 applicants/second
- Output hash: `7ddd0a51edca82022b7186e75971f00a6c15652ed9131a052c069c208e34af29`

This is an in-process algorithm benchmark, not an end-to-end HTTP/PostgreSQL load test. Docker-based live latency, Redis, and database measurements remain to be recorded on a Docker-enabled host. The algorithm is sorted and mutates an in-memory copy, so database and network partitioning would dominate at full scale. Scale by partitioning allocation runs by exam/district, batching writes, and running workers horizontally.

## Ports

- Web: 5173
- Registration: 3001
- Allocation: 3002
- Scanning/scoring: 3003
- Payment simulator: 3010
- Redis: 6379
- MinIO: 9000/9001
