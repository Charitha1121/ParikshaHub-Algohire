CREATE TABLE IF NOT EXISTS batches (
  batch_id TEXT PRIMARY KEY,
  batch_content_hash TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS sheets (
  batch_id TEXT NOT NULL REFERENCES batches(batch_id),
  sheet_id TEXT NOT NULL,
  object_key TEXT,
  state TEXT NOT NULL,
  batch_content_hash TEXT NOT NULL,
  PRIMARY KEY (batch_content_hash, sheet_id)
);
CREATE TABLE IF NOT EXISTS review_queue (
  batch_content_hash TEXT NOT NULL,
  sheet_id TEXT NOT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (batch_content_hash, sheet_id)
);
CREATE TABLE IF NOT EXISTS answer_keys (
  key_version TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  effective_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS normalisation_versions (
  normalisation_version TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  effective_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS marks (
  sheet_id TEXT NOT NULL,
  key_version TEXT NOT NULL,
  normalisation_version TEXT NOT NULL,
  image_object_key TEXT NOT NULL,
  marks NUMERIC NOT NULL,
  PRIMARY KEY (sheet_id, key_version)
);
CREATE TABLE IF NOT EXISTS results (
  applicant_id TEXT PRIMARY KEY,
  marks NUMERIC NOT NULL,
  result_state TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS outbox (
  event_id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  version INTEGER NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  trace_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  sent_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS processed_events (
  event_id TEXT NOT NULL,
  consumer TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (event_id, consumer)
);
