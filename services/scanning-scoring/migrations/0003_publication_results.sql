CREATE TABLE IF NOT EXISTS result_publications (
  publication_id TEXT PRIMARY KEY,
  applicant_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  marks NUMERIC NOT NULL,
  state TEXT NOT NULL DEFAULT 'HIDDEN',
  publish_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  correction_reason TEXT,
  result_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (applicant_id, revision)
);

CREATE TABLE IF NOT EXISTS department_notifications (
  department_id TEXT PRIMARY KEY,
  notification_id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  signature TEXT NOT NULL,
  acknowledged_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public_result_read_model (
  applicant_id TEXT PRIMARY KEY,
  latest_revision INTEGER NOT NULL,
  marks NUMERIC NOT NULL,
  published_at TIMESTAMPTZ,
  visible BOOLEAN NOT NULL DEFAULT FALSE,
  result_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
