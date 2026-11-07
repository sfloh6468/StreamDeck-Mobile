CREATE TABLE IF NOT EXISTS "password_reset_audits" (
  "id" serial PRIMARY KEY,
  "actor_account_id" integer NOT NULL,
  "target_account_id" integer NOT NULL,
  "occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
  "outcome" text DEFAULT 'success' NOT NULL
);
CREATE INDEX IF NOT EXISTS "password_reset_audits_time_idx"
  ON "password_reset_audits" ("occurred_at");
