import { test } from "node:test";
import assert from "node:assert/strict";
import { probeDestination, createDestinationChecker } from "../server/destination-health";
import { DESTINATION_IDENTITY } from "../shared/published-origin";

const origin = "https://hotel.example.com";
const respond = (body: string, status = 200) => (async () => new Response(body, { status })) as typeof fetch;
test("checks the fixed identity path without redirects or credentials", async () => {
  const result = await probeDestination(origin, (async (url, options) => {
    assert.equal(url, `${origin}/api/qr-destination-identity`);
    assert.equal(options?.redirect, "manual");
    assert.equal(options?.headers && (options.headers as any).Cookie, undefined);
    return Response.json({ app: DESTINATION_IDENTITY });
  }) as typeof fetch);
  assert.equal(result.status, "healthy");
  assert.equal(result.origin, origin);
  assert.ok(Date.parse(result.checkedAt));
});
test("rejects wrong apps, oversized responses, errors and redirects", async () => {
  for (const body of ["<html>Another app</html>", '{"app":"other"}', "x".repeat(4097)]) {
    assert.equal((await probeDestination(origin, respond(body))).status, "wrong-app");
  }
  for (const status of [301, 302, 404, 500]) {
    assert.equal((await probeDestination(origin, respond("", status))).status, "http");
  }
});
test("reports DNS, TLS and network failures distinctly", async () => {
  for (const [code, status] of [["ENOTFOUND", "dns"], ["EAI_AGAIN", "dns"], ["CERT_HAS_EXPIRED", "tls"], ["DEPTH_ZERO_SELF_SIGNED_CERT", "tls"], ["ECONNREFUSED", "network"]]) {
    const fetcher = (async () => { throw Object.assign(new Error("fetch failed"), { cause: { code } }); }) as typeof fetch;
    assert.equal((await probeDestination(origin, fetcher)).status, status);
  }
});
test("bounds both connection and stalled body time", async () => {
  assert.equal((await probeDestination(origin, (() => new Promise(() => {})) as typeof fetch, 10)).status, "timeout");
  const fetcher = (async () => new Response(new ReadableStream({ start() {} }))) as typeof fetch;
  assert.equal((await probeDestination(origin, fetcher, 10)).status, "timeout");
});
test("deduplicates concurrent checks and caches failures too", async () => {
  let calls = 0;
  const checker = createDestinationChecker(async () => {
    calls++;
    return probeDestination(origin, respond("", 503));
  });
  const values = await Promise.all([checker(), checker(), checker()]);
  assert.equal(calls, 1);
  assert.equal(values[0].status, "http");
  assert.deepEqual(await checker(), values[0]);
  assert.equal(calls, 1);
});
