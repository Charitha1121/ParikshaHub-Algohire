CREATE TABLE IF NOT EXISTS auth_users (
  user_id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('CANDIDATE','ADMIN','EXAM_CONTROLLER','FINANCE','SCANNING_OPERATOR','REVIEWER','DEPARTMENT')),
  display_name TEXT NOT NULL,
  credential_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS objections (
  objection_id TEXT PRIMARY KEY,
  applicant_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  fee_paid_minor INTEGER NOT NULL CHECK (fee_paid_minor = 10000),
  state TEXT NOT NULL DEFAULT 'PENDING',
  resolution TEXT,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS refunds (
  refund_id TEXT PRIMARY KEY,
  objection_id TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  CHECK (amount_minor = 10000)
);

CREATE TABLE IF NOT EXISTS notifications (
  notification_id TEXT PRIMARY KEY,
  recipient TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('SMS','WHATSAPP','DEPARTMENT')),
  template TEXT NOT NULL,
  exam_event TEXT NOT NULL,
  state TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ,
  last_error TEXT,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (recipient, channel, template, exam_event)
);

CREATE TABLE IF NOT EXISTS notification_attempts (
  attempt_id TEXT PRIMARY KEY,
  notification_id TEXT NOT NULL REFERENCES notifications(notification_id),
  outcome TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL,
  detail TEXT
);
