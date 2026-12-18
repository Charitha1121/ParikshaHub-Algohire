CREATE TABLE IF NOT EXISTS gateway_observations (
  gateway_transaction_id TEXT NOT NULL,
  source TEXT NOT NULL,
  state TEXT NOT NULL,
  observed_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (gateway_transaction_id, source, observed_at)
);

CREATE INDEX IF NOT EXISTS idx_gateway_observations_tx
  ON gateway_observations(gateway_transaction_id);
