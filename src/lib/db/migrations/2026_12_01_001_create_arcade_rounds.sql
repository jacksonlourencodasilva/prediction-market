CREATE TABLE IF NOT EXISTS arcade_rounds (
  id char(26) PRIMARY KEY DEFAULT generate_ulid(),
  user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  game_slug text NOT NULL,
  bet_cents bigint NOT NULL CHECK (bet_cents > 0),
  max_payout_cents bigint NOT NULL CHECK (max_payout_cents >= 0),
  payout_cents bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open',
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_arcade_rounds_user_game ON arcade_rounds (user_id, game_slug);
CREATE INDEX IF NOT EXISTS idx_arcade_rounds_status ON arcade_rounds (status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_arcade_rounds_open_unique
  ON arcade_rounds (user_id, game_slug)
  WHERE status = 'open';
