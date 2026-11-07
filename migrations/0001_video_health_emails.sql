-- Additive migration; alternatively use the project's npm run db:push.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS video_health_emails_enabled boolean NOT NULL DEFAULT true;
CREATE TABLE IF NOT EXISTS video_health_digests (
  id serial PRIMARY KEY,
  manager_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hotels jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  cancelled_at timestamptz
);
CREATE INDEX IF NOT EXISTS video_health_digests_pending_idx ON video_health_digests(next_attempt_at);
