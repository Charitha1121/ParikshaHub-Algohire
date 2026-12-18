CREATE TABLE IF NOT EXISTS centres (
  centre_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  district TEXT NOT NULL,
  ground_floor_capacity INTEGER NOT NULL DEFAULT 0,
  CHECK (ground_floor_capacity >= 0)
);
CREATE TABLE IF NOT EXISTS seats (
  centre_id TEXT NOT NULL REFERENCES centres(centre_id),
  shift INTEGER NOT NULL,
  seat_type TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  allocated INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (centre_id, shift, seat_type),
  CHECK (capacity >= 0),
  CHECK (allocated >= 0),
  CHECK (allocated <= capacity)
);
CREATE TABLE IF NOT EXISTS preferences (
  applicant_id TEXT PRIMARY KEY,
  district TEXT NOT NULL,
  rank INTEGER NOT NULL,
  application_time TIMESTAMPTZ NOT NULL,
  accessibility_need BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS allocation_runs (
  run_id TEXT PRIMARY KEY,
  input_hash TEXT NOT NULL,
  output_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS allocations (
  run_id TEXT NOT NULL REFERENCES allocation_runs(run_id),
  applicant_id TEXT NOT NULL,
  centre_id TEXT NOT NULL,
  shift INTEGER NOT NULL,
  PRIMARY KEY (run_id, applicant_id)
);
CREATE TABLE IF NOT EXISTS admit_card_requests (
  applicant_id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  trace_id TEXT NOT NULL,
  object_key TEXT,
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

CREATE TABLE IF NOT EXISTS admit_cards (
  applicant_id TEXT PRIMARY KEY,
  object_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL,
  trace_id TEXT NOT NULL,
  generated_at TIMESTAMPTZ
);
