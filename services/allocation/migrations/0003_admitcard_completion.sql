ALTER TABLE admit_cards ADD COLUMN IF NOT EXISTS photo_object_key TEXT;
ALTER TABLE admit_cards ADD COLUMN IF NOT EXISTS verification_id TEXT;
ALTER TABLE admit_cards ADD COLUMN IF NOT EXISTS invalidated_at TIMESTAMPTZ;
ALTER TABLE admit_cards ADD COLUMN IF NOT EXISTS replacement_for TEXT;

CREATE TABLE IF NOT EXISTS admit_card_photos (
  applicant_id TEXT PRIMARY KEY,
  object_key TEXT NOT NULL,
  photo_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
