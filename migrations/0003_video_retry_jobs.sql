-- Additive migration; alternatively use npm run db:push before starting servers.
CREATE TABLE IF NOT EXISTS video_retry_jobs (
  id text PRIMARY KEY,
  user_id integer NOT NULL,
  requested_by integer NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  videos jsonb NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  error text
);
CREATE INDEX IF NOT EXISTS video_retry_jobs_hotel_idx ON video_retry_jobs(user_id);
