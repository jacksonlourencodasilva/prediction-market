DROP TABLE IF EXISTS parimutuel_bets CASCADE;
DROP TABLE IF EXISTS parimutuel_resolutions CASCADE;
DROP TABLE IF EXISTS parimutuel_outcomes CASCADE;
DROP TABLE IF EXISTS parimutuel_markets CASCADE;
DROP TABLE IF EXISTS points_ledger CASCADE;
DROP TABLE IF EXISTS pix_charges CASCADE;
DROP TABLE IF EXISTS lunium_webhook_events CASCADE;

CREATE TABLE IF NOT EXISTS market_bets (
  id char(26) PRIMARY KEY DEFAULT generate_ulid(),
  condition_id text NOT NULL REFERENCES conditions (id) ON DELETE CASCADE ON UPDATE CASCADE,
  token_id text NOT NULL,
  outcome_index integer NOT NULL,
  user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  payout_cents bigint,
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_market_bets_condition_id ON market_bets (condition_id);
CREATE INDEX IF NOT EXISTS idx_market_bets_user_id ON market_bets (user_id);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id char(26) PRIMARY KEY DEFAULT generate_ulid(),
  user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  amount_cents bigint NOT NULL,
  kind text NOT NULL,
  reference text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_id ON wallet_transactions (user_id);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_kind ON wallet_transactions (kind);

CREATE TABLE IF NOT EXISTS wallet_pix_charges (
  id char(26) PRIMARY KEY DEFAULT generate_ulid(),
  user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'pending',
  copy_paste text,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_wallet_pix_charges_user_id ON wallet_pix_charges (user_id);
CREATE INDEX IF NOT EXISTS idx_wallet_pix_charges_status ON wallet_pix_charges (status);
