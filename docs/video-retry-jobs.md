# Hotel retry jobs

Apply `migrations/0003_video_retry_jobs.sql` (or the project's `npm run db:push`)
before starting updated servers. The post-merge script already pushes the schema.

## Ownership and reconnecting

- Jobs belong to a hotel library, not a browser or login session. Sub-accounts
  resolve to their parent library. Shared videos are checked as part of the
  requesting library's snapshot.
- Active managers and supervisors can start and inspect jobs across hotels,
  matching the existing staff library permissions. Guests cannot access jobs.
  The initiating account ID is retained internally, without credentials.
- One queued/running retry is allowed per library. Simultaneous starts from tabs,
  staff accounts, or server instances return the existing job.
- POST `/api/videos/health-check/:userId/unavailable` now returns HTTP 202 and a
  JSON job snapshot, regardless of Accept. It no longer streams a request-bound
  result. GET `/api/videos/retry-jobs` returns the latest retained job per hotel.
- The manager page polls every two seconds, rediscovers jobs after reload, shows
  connection failures without claiming the work stopped, and offers View results.
  A lost start response is safe to retry: an active job is returned, not duplicated.

## Recovery and expiry

- A database worker lock prevents parallel workers on one hotel's retry. Up to
  two local workers run at once; queued work is picked up every 15 seconds.
- Each result is checkpointed. Reloading or closing the page never cancels work.
  On server startup the worker resumes unfinished jobs from their checkpoint.
- A crash between a provider response and its saved checkpoint can repeat that
  one check. This is not an exactly-once external request guarantee. Saved results
  are not rechecked. Provider uncertainty remains distinct from unavailability.
- Changed URLs or videos no longer in the library are skipped with an unknown
  result rather than checking a stale URL.
- An unfinished job expires 24 hours after creation when its worker next runs.
  Completed checks remain saved and the manager sees an explicit expiry message.
  Terminal summaries are retained for 24 hours, then deleted by recovery cleanup.
- Browser-independent jobs still need a running server instance. Scale-to-zero
  or a server outage pauses execution until an instance starts again; saved
  checkpoints survive. This feature does not configure an always-on worker.
- Full-library checks, single-video checks and cross-hotel checks are separate
  operations; this per-hotel retry does not coordinate their provider requests.
