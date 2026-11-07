import { test } from "node:test";
import assert from "node:assert/strict";
import { publishedOrigin, roomStayLink } from "../shared/published-origin";

test("preserves current printed destinations by default", () => {
  assert.equal(roomStayLink(publishedOrigin(undefined), 2, "001"), "https://streamdeck.tv/stay/2/001");
});

test("supports normalized published domains and encodes room numbers unchanged", () => {
  assert.equal(publishedOrigin("https://HOTEL.example.com/"), "https://hotel.example.com");
  assert.equal(publishedOrigin("https://streamdeck.replit.app"), "https://streamdeck.replit.app");
  assert.equal(roomStayLink(publishedOrigin("https://hotel.example.com"), 2, "01 /?#é"), "https://hotel.example.com/stay/2/01%20%2F%3F%23%C3%A9");
});

for (const value of [
  "", " https://streamdeck.tv", "https://streamdeck.tv\n", "http://streamdeck.tv",
  "//streamdeck.tv", "https://user:password@streamdeck.tv", "https://@streamdeck.tv",
  "https://localhost", "https://foo.localhost", "https://127.0.0.1", "https://2130706433",
  "https://0x7f000001", "https://[::1]", "https://10.0.0.1", "https://hotel.local",
  "https://hotel.internal", "https://hotel", "https://hotel.test", "https://hotel.lan",
  "https://preview.replit.dev", "https://replit.dev", "https://preview.repl.co",
  "https://preview.replit.dev.", "https://streamdeck.tv:443", "https://streamdeck.tv:5000",
  "https://streamdeck.tv/stay", "https://streamdeck.tv/..", "https://streamdeck.tv?",
  "https://streamdeck.tv#pass", "https://streamdeck.tv\\", "https://-hotel.com",
]) {
  test(`rejects unsafe origin ${JSON.stringify(value)}`, () => {
    assert.throws(() => publishedOrigin(value), /PUBLISHED_ORIGIN must be/);
  });
}
