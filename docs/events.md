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
