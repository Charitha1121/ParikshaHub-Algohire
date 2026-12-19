# Event Contract

Every domain event uses:

```json
{
  "event_id": "uuid",
  "type": "domain.event",
  "version": 1,
  "occurred_at": "ISO-8601",
  "trace_id": "trace-id",
  "payload": {}
}
```

Redis Streams use consumer groups. Consumers tolerate duplicate IDs, reordering, unknown versions, and older versions. Unknown or newer unsupported versions are ignored or sent to an explicit dead-letter state.

| Event | Producer | Consumer | Idempotency key | Retry/DLQ |
|---|---|---|---|---|
| `fee.succeeded` | Registration/payments | Allocation/scoring workflows | gateway transaction ID | Outbox relay; retry then DLQ |
| `admitcard.generate` | Allocation API | Admit-card worker | applicant ID/job ID | 5 attempts with exponential backoff; admitcard-dlq |
| `sheet.uploaded` | Scanning/scoring | Ingest/scoring workers | batch hash + chunk index | Processed-event dedupe and retry |
| `sheet.scored` | Scanning/scoring | Read model/publication | sheet, key, normalisation | Processed-event dedupe and retry |
| `result.published` | Scanning/scoring | Public lookup/departments | applicant + revision | Durable read-model transaction; signed department retry |
| `refund.queued` | Registration/payments | Refund processor | objection ID | Unique refund row prevents duplicate payment |
