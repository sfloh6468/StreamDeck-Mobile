import assert from "node:assert/strict";
import { after, test } from "node:test";
import "./isolated-database";

// Never load storage until the disposable-cluster guard has run.
const { storage } = await import("../../server/storage");
const { pool } = await import("../../server/db");
after(() => pool.end());

const tables = ["users", "videos", "video_shares", "guest_access_codes", "service_buttons", "pms_guests", "allowed_ips"] as const;
type Snapshot = Record<typeof tables[number], Record<string, any>[]>;
async function snapshot(): Promise<Snapshot> {
  const result = {} as Snapshot;
  for (const table of tables) {
    result[table] = (await pool.query(`SELECT * FROM ${table} ORDER BY id`)).rows;
  }
  return result;
}

let sequence = 0;
async function fixture() {
  const prefix = `deletion-${++sequence}`;
  const account = (name: string, parentUserId?: number) =>
    storage.createUser({ username: `${prefix}-${name}`, password: "test-only", parentUserId });
  const owner = await account("owner");
  const child = await account("child", owner.id);
  const sibling = await account("sibling", owner.id);
  const recipient = await account("recipient");
  const recipientChild = await account("recipient-child", recipient.id);
  const unrelated = await account("unrelated");
  const unrelatedChild = await account("unrelated-child", unrelated.id);
  const accounts = [owner, child, sibling, recipient, recipientChild, unrelated, unrelatedChild];
  const ownedVideos = [];
  for (const user of accounts) {
    ownedVideos.push(await storage.createVideo({
      userId: user.id, title: `${prefix}-${user.id}`, youtubeUrl: "https://youtu.be/test0000001",
    }));
    await storage.createAccessCodes([{ userId: user.id, code: `${prefix}-${user.id}`, durationDays: 1 }]);
    await storage.createServiceButton({ userId: user.id, label: "Service" });
    await storage.createPmsGuest({ userId: user.id, roomNumber: "101", guestLastName: "Fixture" });
  }
  // Dense cross-hotel shares exercise incoming, outgoing, and self shares.
  for (const video of ownedVideos) {
    for (const user of accounts) await storage.shareVideo(video.id, user.id);
  }
  await storage.addAllowedIp({ ip: `192.0.2.${sequence}`, label: prefix });
  return { owner, child, sibling, recipient, recipientChild, unrelated, unrelatedChild, ownedVideos };
}

function expectedDeletion(before: Snapshot, userIds: number[], videoIds: number[]): Snapshot {
  const expected = structuredClone(before);
  expected.users = before.users.filter(row => !userIds.includes(row.id));
  expected.videos = before.videos.filter(row => !videoIds.includes(row.id));
  expected.video_shares = before.video_shares.filter(row =>
    !userIds.includes(row.user_id) && !videoIds.includes(row.video_id));
  for (const table of ["guest_access_codes", "service_buttons", "pms_guests"] as const) {
    expected[table] = before[table].filter(row => !userIds.includes(row.user_id));
  }
  return expected;
}

async function assertNoOrphans() {
  for (const table of ["videos", "video_shares", "guest_access_codes", "service_buttons", "pms_guests"]) {
    const result = await pool.query(`SELECT r.id FROM ${table} r LEFT JOIN users u ON u.id = r.user_id WHERE u.id IS NULL`);
    assert.deepEqual(result.rows, [], `${table} must not reference deleted users`);
  }
  assert.deepEqual((await pool.query(`SELECT s.id FROM video_shares s LEFT JOIN videos v ON v.id = s.video_id WHERE v.id IS NULL`)).rows, []);
  assert.deepEqual((await pool.query(`SELECT c.id FROM users c LEFT JOIN users p ON p.id = c.parent_user_id WHERE c.parent_user_id IS NOT NULL AND p.id IS NULL`)).rows, []);
}

test("deleteVideo removes all recipient shares and preserves every other record", async () => {
  const f = await fixture();
  const target = f.ownedVideos[0];
  const before = await snapshot();
  await storage.deleteVideo(target.id);
  const expected = expectedDeletion(before, [], [target.id]);
  assert.deepEqual(await snapshot(), expected);
  for (const user of [f.owner, f.recipient, f.child, f.unrelated]) {
    assert.ok(!(await storage.getVideosByUserId(user.id)).some(v => v.id === target.id));
  }
  await storage.deleteVideo(target.id);
  await storage.deleteVideo(-1);
  assert.deepEqual(await snapshot(), expected, "repeated and missing deletions are harmless");
  await assertNoOrphans();
});

for (const scenario of ["parent", "recipient", "sub-account"] as const) {
  test(`deleteUser cleans ${scenario} associations without deleting other hotels' data`, async () => {
    const f = await fixture();
    const target = scenario === "parent" ? f.owner : scenario === "recipient" ? f.recipient : f.child;
    const removedUsers = scenario === "parent" ? [f.owner.id, f.child.id, f.sibling.id]
      : scenario === "recipient" ? [f.recipient.id, f.recipientChild.id] : [f.child.id];
    const before = await snapshot();
    const removedVideos = before.videos.filter(v => removedUsers.includes(v.user_id)).map(v => v.id);
    const expected = expectedDeletion(before, removedUsers, removedVideos);
    await storage.deleteUser(target.id);
    assert.deepEqual(await snapshot(), expected);
    await assertNoOrphans();
    await storage.deleteUser(target.id);
    await storage.deleteUser(-1);
    assert.deepEqual(await snapshot(), expected, "repeated and missing deletions are harmless");
    for (const user of expected.users) {
      const visibleIds = new Set([
        ...expected.videos.filter(v => v.user_id === user.id).map(v => v.id),
        ...expected.video_shares.filter(s => s.user_id === user.id).map(s => s.video_id),
      ]);
      assert.deepEqual((await storage.getVideosByUserId(user.id)).map(v => v.id).sort((a, b) => a - b),
        [...visibleIds].sort((a, b) => a - b));
    }
  });
}

for (const kind of ["user", "video"] as const) {
  test(`delete ${kind} rolls back all cleanup if the final delete fails`, async () => {
    const f = await fixture();
    const table = kind === "user" ? "users" : "videos";
    const id = kind === "user" ? f.owner.id : f.ownedVideos[0].id;
    await pool.query(`CREATE FUNCTION reject_test_delete() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF OLD.id = ${id} THEN RAISE EXCEPTION 'intentional deletion failure'; END IF; RETURN OLD; END $$`);
    await pool.query(`CREATE TRIGGER reject_test_delete BEFORE DELETE ON ${table} FOR EACH ROW EXECUTE FUNCTION reject_test_delete()`);
    try {
      const before = await snapshot();
      await assert.rejects(kind === "user" ? storage.deleteUser(id) : storage.deleteVideo(id));
      assert.deepEqual(await snapshot(), before, "failed deletion must not partially erase data");
      await assertNoOrphans();
    } finally {
      await pool.query(`DROP TRIGGER reject_test_delete ON ${table}`);
      await pool.query("DROP FUNCTION reject_test_delete()");
    }
  });
}
