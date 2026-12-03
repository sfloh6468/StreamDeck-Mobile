// Own the entire cluster: never accept a caller-provided database connection.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = mkdtempSync(path.join(tmpdir(), "storage-pg-"));
const data = path.join(root, "data");
const socket = path.join(root, "socket");
mkdirSync(socket, { mode: 0o700 });
// Do not inherit DATABASE_URL, PG*, NODE_OPTIONS, or application secrets.
const env = { PATH: process.env.PATH, HOME: root, LANG: "C", NODE_ENV: "test" };
let child: ChildProcess | undefined;
let cleaned = false;

function cleanup() {
  if (cleaned) return;
  child?.kill("SIGTERM");
  const stop = spawnSync("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"], { env, encoding: "utf8" });
  // A failed initdb has no server to stop. Never remove a running cluster.
  const status = spawnSync("pg_ctl", ["-D", data, "status"], { env, encoding: "utf8" });
  if (status.status === 0) throw new Error(`Could not stop disposable PostgreSQL: ${stop.stderr}`);
  rmSync(root, { recursive: true, force: true });
  cleaned = true;
}
async function run(command: string, args: string[], commandEnv = env) {
  await new Promise<void>((resolve, reject) => {
    child = spawn(command, args, { env: commandEnv, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      child = undefined;
      code === 0 ? resolve() : reject(new Error(`${command} failed (${signal ?? code})`));
    });
  });
}
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    cleanup();
    process.exit(signal === "SIGINT" ? 130 : 143);
  });
}
try {
  await run("initdb", ["-D", data, "-U", "storage_test", "-A", "trust", "--no-locale", "--encoding=UTF8"]);
  await run("pg_ctl", ["-D", data, "-l", path.join(root, "postgres.log"), "-o",
    `-c listen_addresses='' -c unix_socket_directories='${socket}' -c unix_socket_permissions=0700`, "-w", "start"]);
  const testEnv = {
    ...env,
    STORAGE_TEST_SOCKET: socket,
    DATABASE_URL: `postgresql://storage_test@localhost/postgres?host=${encodeURIComponent(socket)}`,
  };
  // Use the current schema, not a hand-maintained copy of table definitions.
  await run(process.execPath, ["node_modules/drizzle-kit/bin.cjs", "push", "--config=drizzle.config.ts"], testEnv);
  if (process.argv.includes("--browser")) {
    await run(process.execPath, ["node_modules/@playwright/test/cli.js", "test", "--config=playwright.sessions.config.ts"], testEnv);
  } else if (process.argv.includes("--retry-jobs")) {
    await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/video-retry-jobs.test.ts"], testEnv);
  } else if (process.argv.includes("--bulk-retry")) {
    await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/bulk-video-retry.test.ts"], testEnv);
  } else {
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/shared-library.test.ts"], testEnv);
  // Separate processes, sequentially: the storage suite verifies an empty cluster.
  // Route fixtures use distinct names and exercise the same disposable database.
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/library-routes.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/deletion.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/room-access.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/sessions.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/account-passwords.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/password-reset-sessions.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/account-login-limit.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/guest-login-limit.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/access-code-generation.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/video-health-emails.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/video-retry-jobs.test.ts"], testEnv);
  await run(process.execPath, ["--import", "tsx", "--test", "tests/integration/bulk-video-retry.test.ts"], testEnv);
  }
} finally {
  cleanup();
}
