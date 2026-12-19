CREATE TABLE IF NOT EXISTS applicant_district_preferences (
  applicant_id TEXT NOT NULL,
  district TEXT NOT NULL,
  rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 3),
  application_time TIMESTAMPTZ NOT NULL,
  accessibility_need BOOLEAN NOT NULL DEFAULT FALSE,
  scribe_required BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (applicant_id, rank)
);

CREATE TABLE IF NOT EXISTS centre_cancellations (
  centre_id TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  cancelled_at TIMESTAMPTZ NOT NULL
);
