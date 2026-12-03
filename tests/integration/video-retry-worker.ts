import "./isolated-database";
import { runVideoRetryJob } from "../../server/video-retry-jobs";
import { pool } from "../../server/db";

globalThis.fetch = async () => {
  process.send?.({ checking: true });
  if (process.argv[3] === "block") await new Promise(() => {});
  return Response.json({ title: "Fixture metadata" });
};
await runVideoRetryJob(process.argv[2]);
await pool.end();
process.disconnect?.();
