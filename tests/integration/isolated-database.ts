import assert from "node:assert/strict";
import { realpathSync, statSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";

// Import this before any module that opens a database connection.
const socket = process.env.STORAGE_TEST_SOCKET;
assert.ok(socket, "Run npm run test:storage; an isolated cluster is required");
assert.equal(process.env.NODE_ENV, "test");
assert.equal(path.dirname(path.dirname(socket)), realpathSync(tmpdir()));
assert.match(path.basename(path.dirname(socket)), /^storage-pg-/);
assert.equal(path.basename(socket), "socket");
assert.ok(statSync(path.join(socket, ".s.PGSQL.5432")).isSocket());
assert.equal(process.env.DATABASE_URL,
  `postgresql://storage_test@localhost/postgres?host=${encodeURIComponent(socket)}`);

// Export the validated string, not the optional environment-variable type.
const validatedSocket: string = socket;
export { validatedSocket as socket };
