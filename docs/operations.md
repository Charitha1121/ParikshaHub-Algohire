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
pnpm scenario:completion
```

## Recovery procedures

- Restart individual services with `docker compose up -d --build --no-deps <service>`.
- Preserve PostgreSQL, Redis, and MinIO volumes during normal restarts.
- Recreate the database volume only for a disposable test environment.
- Re-run P1-P5 after restoring registration, scoring, and allocation data.
- Re-run migrations with `docker exec -i` against the appropriate database; migrations use `IF NOT EXISTS` where safe.
- MinIO data is stored in the `minio_data` volume.

## Monitoring

- Monitor container health with `docker compose ps`.
- Monitor service restarts and logs with `docker compose logs --tail=200`.
- Alert on unhealthy PostgreSQL/Redis/MinIO containers, repeated worker retries, DLQ growth, and unavailable ports.

## P0 data scale

The configured target is 2,000 applicants, 20 centres, and 3 shifts. Redis AOF and PostgreSQL volumes persist local state.

## P6 measured allocation load test

Verified benchmark on 2026-12-19:

- Applicants: 2,000
- Centres: 20
- Shifts: 3
- Allocated: 2,000
- Final rerun allocation time: 96.44 ms
- Final rerun pure throughput: 20,738 applicants/second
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
