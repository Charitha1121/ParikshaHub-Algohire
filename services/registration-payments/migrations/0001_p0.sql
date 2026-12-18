CREATE TABLE IF NOT EXISTS applicants (
  applicant_id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  payment_id TEXT PRIMARY KEY,
  applicant_id TEXT NOT NULL,
  gateway_transaction_id TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_exam_fee_success_per_applicant
  ON payments(applicant_id) WHERE state = 'SUCCEEDED';
CREATE TABLE IF NOT EXISTS refunds (
  refund_id TEXT PRIMARY KEY,
  objection_id TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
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
