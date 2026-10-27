import assert from "node:assert/strict";
import { after, test } from "node:test";
import { realpathSync, statSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import type { User, Video } from "../../shared/schema";

// Refuse direct invocation against any existing application database.
const socket = process.env.STORAGE_TEST_SOCKET;
assert.ok(socket, "Run npm run test:storage; an isolated cluster is required");
assert.equal(process.env.NODE_ENV, "test");
assert.equal(path.dirname(path.dirname(socket)), realpathSync(tmpdir()));
assert.match(path.basename(path.dirname(socket)), /^storage-pg-/);
assert.equal(path.basename(socket), "socket");
assert.ok(statSync(path.join(socket, ".s.PGSQL.5432")).isSocket());
assert.equal(process.env.DATABASE_URL,
  `postgresql://storage_test@localhost/postgres?host=${encodeURIComponent(socket)}`);
// Dynamic imports are essential: connection safety checks run before db.ts.
const { storage } = await import("../../server/storage");
const { pool } = await import("../../server/db");
after(() => pool.end());

const ids = (rows: Video[]) => rows.map(v => v.id).sort((a, b) => a - b);

test("real shared-library queries preserve hotel isolation through replacement and revocation", async t => {
  const identity = await pool.query("SELECT current_user, current_setting('data_directory') AS directory, inet_server_addr() AS address");
  assert.equal(identity.rows[0].current_user, "storage_test");
  assert.equal(identity.rows[0].directory, path.join(path.dirname(socket), "data"));
  assert.equal(identity.rows[0].address, null, "tests must use the private Unix socket");
  assert.deepEqual(await storage.getUsers(), [], "cluster must start empty");
  const account = (username: string, parentUserId?: number) =>
    storage.createUser({ username, password: "test-only", role: "hotel", parentUserId });
  const owner = await account("owner");
  const recipient = await account("recipient");
  const unrelated = await account("unrelated");
  const ownerRoom = await account("owner-room", owner.id);
  const recipientRoom = await account("recipient-room", recipient.id);
  const unrelatedRoom = await account("unrelated-room", unrelated.id);
  const video = (userId: number, title: string, isAvailable: boolean) =>
    storage.createVideo({ userId, title, youtubeUrl: `https://youtu.be/${title}`, isAvailable });
  const broken = await video(owner.id, "broken00001", false);
  const privateVideo = await video(owner.id, "private0001", false);
  const healthy = await video(owner.id, "healthy0001", true);
  const recipientVideo = await video(recipient.id, "recipient01", false);
  const unrelatedVideo = await video(unrelated.id, "unrelated01", false);
  await storage.shareVideo(broken.id, recipient.id);
  await storage.shareVideo(healthy.id, recipient.id);
  // Ownership plus a self-share must not double-count a video.
  await storage.shareVideo(broken.id, owner.id);
  await storage.shareVideo(broken.id, recipient.id);

  // Routes resolve sub-accounts to their parent before calling storage.
  // Keep that contract explicit: raw storage does not grant inherited access.
  const libraryId = (user: User) => user.parentUserId || user.id;
  async function visible(user: User, expected: Video[]) {
    assert.deepEqual(ids(await storage.getVideosByUserId(libraryId(user))), ids(expected), user.username);
  }
  async function matrix(shared: boolean) {
    for (const user of [owner, ownerRoom]) await visible(user, [broken, privateVideo, healthy]);
    for (const user of [recipient, recipientRoom]) {
      await visible(user, shared ? [broken, healthy, recipientVideo] : [healthy, recipientVideo]);
    }
    for (const user of [unrelated, unrelatedRoom]) await visible(user, [unrelatedVideo]);
    for (const user of [ownerRoom, recipientRoom, unrelatedRoom]) {
      assert.deepEqual(await storage.getVideosByUserId(user.id), []);
    }
  }
  async function counts(ownerCount: number, recipientCount: number) {
    assert.deepEqual(await storage.getUnavailableVideoCountsByUserIds([owner.id, recipient.id, unrelated.id]),
      new Map([[owner.id, ownerCount], [recipient.id, recipientCount], [unrelated.id, 1]]));
    assert.deepEqual(await storage.getUnavailableVideoCountsByUserIds([recipient.id]),
      new Map([[recipient.id, recipientCount]]), "unrequested hotels must not leak");
    assert.deepEqual(await storage.getUnavailableVideoCountsByUserIds([]), new Map());
  }
  await t.test("owner, recipient, and sub-account visibility before replacement", async () => {
    await matrix(true);
    await counts(2, 2);
    assert.equal((await storage.getSharesByVideoId(broken.id)).length, 2);
    assert.deepEqual(ids(await storage.getUnavailableVideosByUserIds([recipient.id])), [recipientVideo.id],
      "owner-only retry query must not include another hotel's shared video");
    assert.deepEqual(await storage.getUnavailableVideosByUserIds([]), []);
  });
  const shares = await storage.getSharesByVideoId(broken.id);
  await t.test("replacement updates the same record for every authorized library", async () => {
    await storage.updateVideo(broken.id, {
      youtubeUrl: "https://youtu.be/replace0001", title: "Approved replacement",
      isAvailable: true, lastCheckedAt: new Date(),
    });
    await matrix(true);
    await counts(1, 1);
    for (const user of [owner, recipient, ownerRoom, recipientRoom]) {
      const found = (await storage.getVideosByUserId(libraryId(user))).find(v => v.id === broken.id)!;
      assert.equal(found.youtubeUrl, "https://youtu.be/replace0001");
      assert.equal(found.title, "Approved replacement");
      assert.equal(found.userId, owner.id);
      assert.equal(found.isAvailable, true);
    }
    assert.deepEqual(await storage.getSharesByVideoId(broken.id), shares);
    assert.deepEqual(await storage.getVideo(unrelatedVideo.id), unrelatedVideo);
    await storage.updateVideoAvailability(broken.id, false, broken.youtubeUrl);
    assert.equal((await storage.getVideo(broken.id))!.isAvailable, true, "stale probe cannot undo replacement");
  });
  await t.test("revocation removes recipient and sub-account access without affecting owner", async () => {
    // Make the replacement unavailable to verify revocation affects counts too.
    await storage.updateVideoAvailability(broken.id, false, "https://youtu.be/replace0001");
    await counts(2, 2);
    await storage.unshareVideo(broken.id, recipient.id);
    await matrix(false);
    await counts(2, 1);
    assert.deepEqual((await storage.getSharesByVideoId(broken.id)).map(s => s.userId), [owner.id]);
    assert.deepEqual((await storage.getSharesByUserId(recipient.id)).map(s => s.videoId), [healthy.id]);
    await storage.unshareVideo(broken.id, recipient.id); // idempotent
    await matrix(false);
    await storage.shareVideo(broken.id, recipient.id);
    await matrix(true);
    await counts(2, 2);
  });
});
