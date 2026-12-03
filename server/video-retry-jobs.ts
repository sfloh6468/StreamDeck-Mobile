import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, lt, isNotNull } from "drizzle-orm";
import { db, pool } from "./db";
import { videoRetryJobs } from "@shared/schema";
import type { VideoRetryJob, UnavailableRetryResult } from "@shared/video-health-progress";
import { storage } from "./storage";
import { runHealthCheck } from "./video-health";

const DAY = 24 * 60 * 60 * 1000;
const CREATE_LOCK = 73401;
const WORK_LOCK = 73402;
type Row = typeof videoRetryJobs.$inferSelect;
const active = ["queued", "running"];
const localWorkers = new Set<string>();
const emptyResult = (): UnavailableRetryResult => ({
  checked: 0, recovered: 0, stillBroken: 0, unknown: 0, results: [],
});
function publicJob(row: Row): VideoRetryJob {
  return {
    id: row.id, userId: row.userId, status: row.status as VideoRetryJob["status"],
    createdAt: row.createdAt.toISOString(), finishedAt: row.finishedAt?.toISOString() ?? null,
    error: row.error, checked: row.result.checked, total: row.videos.length,
    recovered: row.result.recovered, result: row.result,
  };
}

export async function listVideoRetryJobs() {
  const rows = await db.select().from(videoRetryJobs).orderBy(desc(videoRetryJobs.createdAt));
  const seen = new Set<number>();
  return rows.filter(row => {
    if (seen.has(row.userId) || (row.finishedAt && row.finishedAt.getTime() <= Date.now() - DAY)) return false;
    seen.add(row.userId);
    return true;
  }).map(publicJob);
}

export async function startVideoRetryJob(userId: number, requestedBy: number) {
  // Read before acquiring a transaction connection: never nest pool borrowers
  // while concurrent requests wait for the advisory lock.
  const videos = (await storage.getVideosByUserId(userId)).filter(v => !v.isAvailable);
  const row = await db.transaction(async tx => {
    // All callers, including sub-account aliases, must supply the library owner.
    await tx.execute(`SELECT pg_advisory_xact_lock(${CREATE_LOCK}, ${userId})`);
    const [existing] = await tx.select().from(videoRetryJobs)
      .where(and(eq(videoRetryJobs.userId, userId), inArray(videoRetryJobs.status, active)));
    if (existing) return existing;
    const [created] = await tx.insert(videoRetryJobs).values({
      id: randomUUID(), userId, requestedBy, videos, result: emptyResult(),
    }).returning();
    return created;
  });
  void runVideoRetryJob(row.id).catch(() => console.error("[VideoRetry] Worker failed; recovery will retry"));
  return publicJob(row);
}

/** The session lock prevents concurrent workers even during slow provider calls.
 * A lost DB connection releases it; abort before another check/checkpoint.
 * Recovery may repeat only the one check interrupted before its checkpoint.
 */
export async function runVideoRetryJob(id: string) {
  if (localWorkers.has(id) || localWorkers.size >= 2) return;
  localWorkers.add(id);
  try {
    await work(id);
  } finally {
    localWorkers.delete(id);
  }
}

async function work(id: string) {
  const [candidate] = await db.select().from(videoRetryJobs).where(eq(videoRetryJobs.id, id));
  if (!candidate || !active.includes(candidate.status)) return;
  const client = await pool.connect();
  let locked = false;
  let lost = false;
  const onError = () => { lost = true; };
  client.on("error", onError);
  try {
    const lock = await client.query("SELECT pg_try_advisory_lock($1, $2) AS locked", [WORK_LOCK, candidate.userId]);
    locked = lock.rows[0].locked;
    if (!locked) return;
    const [job] = await db.select().from(videoRetryJobs).where(eq(videoRetryJobs.id, id));
    if (!job || !active.includes(job.status)) return;
    await db.update(videoRetryJobs).set({ status: "running" }).where(eq(videoRetryJobs.id, id));
    const result = job.result;
    try {
      for (const snapshot of job.videos.slice(result.checked)) {
        if (lost) return;
        if (Date.now() - job.createdAt.getTime() >= DAY) throw new Error("Retry expired after 24 hours. Completed checks were saved; start a new retry.");
        // Do not check an old URL after it has been edited or a share removed.
        const current = (await storage.getVideosByUserId(job.userId)).find(v => v.id === snapshot.id);
        const checked = current?.youtubeUrl === snapshot.youtubeUrl
          ? (await runHealthCheck([current])).results[0]
          : { id: snapshot.id, userId: snapshot.userId, title: snapshot.title,
              status: "unknown" as const, reason: "Video changed or was removed during retry; not checked." };
        if (lost) return;
        result.results.push(checked);
        result.checked++;
        if (checked.status === "available") result.recovered++;
        else if (checked.status === "unavailable") result.stillBroken++;
        else result.unknown++;
        await db.update(videoRetryJobs).set({ result }).where(eq(videoRetryJobs.id, id));
      }
      if (!lost) await db.update(videoRetryJobs).set({ status: "complete", finishedAt: new Date() }).where(eq(videoRetryJobs.id, id));
    } catch (error) {
      if (!lost) await db.update(videoRetryJobs).set({
        status: "failed", finishedAt: new Date(),
        error: error instanceof Error && error.message.startsWith("Retry expired") ? error.message
          : "Retry failed. Completed checks were saved; start a new retry.",
      }).where(eq(videoRetryJobs.id, id));
    }
  } finally {
    if (locked && !lost) await client.query("SELECT pg_advisory_unlock($1, $2)", [WORK_LOCK, candidate.userId]).catch(() => { lost = true; });
    client.removeListener("error", onError);
    client.release(lost);
  }
}

let recovering = false;
export async function recoverVideoRetryJobs() {
  if (recovering) return;
  recovering = true;
  try {
    await db.delete(videoRetryJobs).where(and(isNotNull(videoRetryJobs.finishedAt), lt(videoRetryJobs.finishedAt, new Date(Date.now() - DAY))));
    const rows = await db.select({ id: videoRetryJobs.id }).from(videoRetryJobs).where(inArray(videoRetryJobs.status, active));
    // Limit dedicated lock connections, leaving the application pool available.
    for (const row of rows) await runVideoRetryJob(row.id);
  } finally {
    recovering = false;
  }
}

export function startVideoRetryWorker() {
  const recover = () => void recoverVideoRetryJobs().catch(() => console.error("[VideoRetry] Recovery failed"));
  recover();
  return setInterval(recover, 15_000).unref();
}
