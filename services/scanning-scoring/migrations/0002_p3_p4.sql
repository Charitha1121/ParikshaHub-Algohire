CREATE TABLE IF NOT EXISTS upload_chunks (
  batch_content_hash TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  content_base64 TEXT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (batch_content_hash, chunk_index)
);

ALTER TABLE marks ADD COLUMN IF NOT EXISTS raw_marks NUMERIC;
ALTER TABLE marks ADD COLUMN IF NOT EXISTS explanations JSONB;

CREATE TABLE IF NOT EXISTS mark_explanations (
  sheet_id TEXT NOT NULL,
  key_version TEXT NOT NULL,
  normalisation_version TEXT NOT NULL,
  explanation JSONB NOT NULL,
  PRIMARY KEY (sheet_id, key_version, normalisation_version)
);
