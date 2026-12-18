# ParikshaHub Solution

## P0 status

P0 provides the Compose topology, independent PostgreSQL databases, Redis AOF, MinIO, shared package, health endpoints, worker containers, migration files, and a minimal React UI. The mandatory P1/P2/P3/P4/P5 implementations and P6/P7 runner/documentation are present.

## Scenario status

| Scenario | Status | Evidence |
|---|---|---|
| P0 infrastructure | Implemented | `docker compose up --build`, health smoke |
| 1 - payment callback reconciliation | Implemented | `pnpm scenario:p1` |
| 2 - centre allocation | Implemented | `pnpm scenario:p2` |
| 4 - admit-card generation | Implemented | `pnpm scenario:p3-p5` |
| 7 - answer-sheet ingestion | Implemented | `pnpm scenario:p3-p5` |
| 10 - answer-key revision | Implemented | `pnpm scenario:p3-p5` |
| 11 - objection workflow | Not implemented | Tier 2 stretch; no passing scenario test |
| 5 - fee/refund handling | Partial | Fee callback reconciliation implemented; objection refund workflow not implemented |
| 9 - normalisation/revision | Implemented | Versioned normalisation and marks explanation in P4 |
| 16 - notification workflow | Not implemented | Optional notification worker was not implemented |
| 3 - application workflow | Partial | Applicant and payment records exist; no complete application status workflow |
| 12 - read model | Partial | Separate service APIs and minimal UI; no cross-service read model |
| 13 - result publication | Partial | Scoring result storage exists; no publication API tested |

## Known limitations

- Docker and Docker Compose were unavailable on the implementation host, so container startup and live scenario runners are not claimed as passing.
- `/docs/brief.pdf` was absent, so scenario details beyond the invitation scope could not be verified line-by-line.
- Sheet upload stores chunk payloads in PostgreSQL; production object storage integration should move payloads to MinIO/S3.
- Admit cards generate deterministic object records, but do not render a real PDF.

## Architecture decisions

- Monorepo: pnpm workspaces isolate deployable packages while enabling shared contracts.
- Database ownership: registration, allocation, and scoring use separate PostgreSQL containers and no cross-database reads.
- Messaging: Redis Streams carry domain events; Redis AOF improves scaled-down durability. BullMQ is intended for heavy jobs.
- Consistency: state and outbox writes are to share a database transaction. The relay marks sent after publication. Consumers use processed events and database uniqueness; delivery remains at-least-once.
- Money: exam-fee success is constrained per applicant. Gateway callback and status reconcile share a gateway-transaction-keyed state machine.
- Allocation: accessibility and deterministic ranking rules are documented for implementation in P2.
- Scanning: unreadable sheets go to review; publication waits for an empty review queue.
- Scoring: answer keys and normalisation are versioned.
- Time: domain code uses an injected Clock. FixedClock supports test control.
- Tracing: edge trace IDs are returned in `x-trace-id` and included in envelopes and structured logs.

## Open decisions

| Topic | Options | Decision |
|---|---|---|
| Speed vs publication correctness | Fast provisional publication; publish only after review | Correctness wins: publication blocks on review queue |
| Fee waiver vs uniqueness | Separate waiver flag; uniqueness plus approved waiver | Exam-fee success remains unique; waived fee creates no success row |
| Callback vs status disagreement | Status wins; callback wins; reconcile timestamp | Any observed success is terminal. A failed observation cannot revoke success; failed is final only when no success has ever been observed. |
| Dropped question blanks | Zero; not scored | Dropped questions award zero for blank and full mark for correct if the question-specific key specifies it |
| Accessibility seat scarcity | District preference wins; accessibility wins | Accessibility candidates are ordered first and prefer ground-floor/scribe seats, then receive a standard seat only when ground-floor capacity is exhausted |
| Centre cancellation | Re-run from scratch; retain assignments | Prefer minimal-disturbance stable matching, preserving assignments where feasible |
| SMS loss | Duplicate prevention only; deduplicate notification IDs | Dedupe by `(recipient, template, exam-event)` and tolerate provider loss |
| Normalisation rounding | Raw before rank; rounded before rank | Round normalised marks before rank; retain raw precision in explanation |
| Tie-break | Marks only; mark then applicant ID | Rank normalised rounded mark, then applicant ID, then stable result ID |

## Environment assumptions

- `X-Trace-ID` and `x-trace-id` are accepted.
- P0 uses 2,000 applicants, 20 centres, and 3 shifts for seed size.
- Docker services bind local ports only.
- The PDF brief was absent, so open scenario details must be validated against the invitation-provided scope.

## AI use

AI generated P0 scaffolding and documentation. Output is checked by TypeScript builds, Vitest tests, migration review, and Docker smoke checks when Docker is available.
