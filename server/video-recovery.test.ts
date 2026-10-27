import { test } from "node:test";
import assert from "node:assert/strict";
import { parseVideoUrl, probeVideo } from "./video-probe";

test("URL validation rejects spoofed hosts and accepts supported variants", () => {
  for (const url of ["https://youtube.com.evil.com/watch?v=abcdefghijk", "javascript:alert(1)", "https://example.com/?youtube.com", "https://youtube.com/watch?v=bad"])
    assert.equal(parseVideoUrl(url), null);
  for (const path of ["watch?v=abcdefghijk", "embed/abcdefghijk", "shorts/abcdefghijk", "live/abcdefghijk"])
    assert.equal(parseVideoUrl(`https://www.youtube.com/${path}`)?.id, "abcdefghijk");
});
test("provider failures distinguish removal from transient issues", async () => {
  const original = global.fetch;
  try {
    for (const [http, expected] of [[200, "available"], [404, "unavailable"], [410, "unavailable"], [403, "unknown"], [429, "unknown"], [503, "unknown"]] as const) {
      global.fetch = async () => new Response(JSON.stringify({ title: "Test" }), { status: http });
      assert.equal((await probeVideo("https://youtu.be/abcdefghijk")).status, expected);
    }
    global.fetch = async () => { throw new Error("timeout"); };
    assert.equal((await probeVideo("https://youtu.be/abcdefghijk")).status, "unknown");
  } finally { global.fetch = original; }
});
test("recovery preserves known state on uncertainty; searches validate and exclude originals", async () => {
  const { storage } = await import("./storage");
  const { runHealthCheck, searchYouTubeByTitle } = await import("./video-health");
  const original = global.fetch;
  const update = storage.updateVideoAvailability;
  const writes: boolean[] = [];
  storage.updateVideoAvailability = async (_id, available) => { writes.push(available); };
  try {
    const video = { id: 1, userId: 1, title: "Test", youtubeUrl: "https://youtu.be/abcdefghijk", isAvailable: true } as any;
    global.fetch = async () => new Response("", { status: 403 });
    const unknown = await runHealthCheck([video]);
    assert.equal(unknown.unknown, 1);
    assert.deepEqual(writes, []);
    global.fetch = async () => new Response("", { status: 404 });
    assert.equal((await runHealthCheck([video])).unavailable, 1);
    global.fetch = async () => new Response('{"title":"Test"}');
    assert.equal((await runHealthCheck([video])).results[0].status, "available");
    assert.deepEqual(writes, [false, true]);
    process.env.YOUTUBE_API_KEY = "fixture-only";
    const nodes = ["abcdefghijk", "12345678901", "12345678901", "12345678902"].map(videoId => ({id:{videoId},snippet:{title:"Test"}}));
    global.fetch = async url => String(url).includes("/youtube/v3/search?")
      ? new Response(JSON.stringify({ items: nodes }))
      : String(url).includes("12345678902") ? new Response("", { status: 404 }) : new Response('{"title":"Test"}');
    const suggestions = await searchYouTubeByTitle("Test", 3, video.youtubeUrl);
    assert.deepEqual(suggestions.map(s => s.videoId), ["12345678901"]);
    global.fetch = async () => new Response("blocked", { status: 429 });
    await assert.rejects(searchYouTubeByTitle("Test"), /quota or rate limit/);
  } finally {
    global.fetch = original;
    storage.updateVideoAvailability = update;
  }
});
