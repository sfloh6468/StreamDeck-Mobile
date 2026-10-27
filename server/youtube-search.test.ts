import { test } from "node:test";
import assert from "node:assert/strict";
import { searchYouTubeByTitle } from "./youtube-search";

test("supported search request, bounded candidates, exclusions and metadata checks", async () => {
  process.env.YOUTUBE_API_KEY = "fixture-only";
  const originalFetch = global.fetch;
  const probed: string[] = [];
  const ids = ["abcdefghijk", "12345678901", "12345678901", "bad", "12345678902", "12345678903", "12345678904"];
  try {
    global.fetch = async (url, init) => {
      const u = new URL(String(url));
      if (u.hostname === "www.googleapis.com") {
        assert.equal(u.pathname, "/youtube/v3/search");
        assert.equal(u.searchParams.get("q"), "Music & travel");
        assert.equal(u.searchParams.get("type"), "video");
        assert.equal(u.searchParams.get("videoEmbeddable"), "true");
        assert.equal(u.searchParams.get("maxResults"), "10");
        assert.equal(u.searchParams.has("key"), false);
        assert.equal(new Headers(init?.headers).get("X-Goog-Api-Key"), "fixture-only");
        assert.ok(init?.signal);
        return Response.json({ items: ids.map(videoId => ({ id: { videoId }, snippet: { title: "Test" } })) });
      }
      const id = new URL(u.searchParams.get("url")!).searchParams.get("v")!;
      probed.push(id);
      if (id === "12345678902") return new Response("", { status: 404 });
      if (id === "12345678903") return new Response("", { status: 403 });
      return Response.json({ title: "Test" });
    };
    const results = await searchYouTubeByTitle("Music & travel", 1, "https://youtube.com/shorts/abcdefghijk");
    assert.deepEqual(results.map(s => s.videoId), ["12345678901"]);
    assert.deepEqual(probed, ["12345678901", "12345678902", "12345678903", "12345678904"]);
  } finally { global.fetch = originalFetch; }
});

test("clear failures never leak provider responses or credentials", async () => {
  const originalFetch = global.fetch;
  try {
    delete process.env.YOUTUBE_API_KEY;
    global.fetch = async () => { assert.fail("Missing configuration must not make requests"); };
    await assert.rejects(searchYouTubeByTitle("Test"), /not configured.*YOUTUBE_API_KEY/);
    process.env.YOUTUBE_API_KEY = "fixture-only";
    for (const [status, reason, expected] of [
      [403, "quotaExceeded", /quota or rate limit/],
      [403, "dailyLimitExceeded", /quota or rate limit/],
      [429, "", /quota or rate limit/],
      [400, "keyInvalid", /configuration was rejected/],
      [401, "", /configuration was rejected/],
      [403, "accessNotConfigured", /configuration was rejected/],
      [403, "ipRefererBlocked", /configuration was rejected/],
      [503, "", /unavailable.*503/],
    ] as const) {
      global.fetch = async () => Response.json({ error: { message: "fixture-only", errors: [{ reason }] } }, { status });
      await assert.rejects(searchYouTubeByTitle("Test"), (error: Error) => {
        assert.match(error.message, expected);
        assert.match(error.message, /manually/);
        assert.doesNotMatch(error.message, /fixture-only/);
        return true;
      });
    }
    global.fetch = async () => { throw new Error("fixture-only"); };
    await assert.rejects(searchYouTubeByTitle("Test"), /timed out or could not connect/);
    for (const body of ["bad-json", "{}", '{"items":null}']) {
      global.fetch = async () => new Response(body);
      await assert.rejects(searchYouTubeByTitle("Test"), /unexpected response/);
    }
    global.fetch = async () => Response.json({ items: [] });
    assert.deepEqual(await searchYouTubeByTitle("Test"), []);
    global.fetch = async url => String(url).includes("googleapis.com")
      ? Response.json({ items: [{ id: { videoId: "12345678901" } }] })
      : new Response("", { status: 403 });
    await assert.rejects(searchYouTubeByTitle("Test"), /Could not verify replacement candidates/);
  } finally { global.fetch = originalFetch; }
});
