import { test } from "node:test";
import assert from "node:assert/strict";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { emailTransportConfigured, sendResendRequest } from "./email-transport";

test("explicit connector transport preserves payload, timeout and idempotency; rejects failures", async t => {
  const oldMode = process.env.VIDEO_HEALTH_EMAIL_TRANSPORT;
  const oldKey = process.env.RESEND_API_KEY;
  const original = ReplitConnectors.prototype.proxy;
  t.after(() => {
    ReplitConnectors.prototype.proxy = original;
    if (oldMode === undefined) delete process.env.VIDEO_HEALTH_EMAIL_TRANSPORT;
    else process.env.VIDEO_HEALTH_EMAIL_TRANSPORT = oldMode;
    if (oldKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = oldKey;
  });
  delete process.env.RESEND_API_KEY;
  delete process.env.VIDEO_HEALTH_EMAIL_TRANSPORT;
  assert.equal(emailTransportConfigured(), false);
  process.env.VIDEO_HEALTH_EMAIL_TRANSPORT = "invalid";
  assert.equal(emailTransportConfigured(), false);
  process.env.VIDEO_HEALTH_EMAIL_TRANSPORT = "connector";
  assert.equal(emailTransportConfigured(), true);
  let response = new Response(JSON.stringify({ id: "accepted" }));
  ReplitConnectors.prototype.proxy = async (name, path, options) => {
    assert.equal(name, "resend");
    assert.equal(path, "/emails");
    assert.equal(options?.method, "POST");
    assert.equal(options?.headers?.["Idempotency-Key"], "digest-test");
    assert.equal(options?.headers?.Authorization, undefined);
    assert.ok(options?.signal);
    assert.deepEqual(JSON.parse(options?.body as string), { subject: "fixture" });
    return response;
  };
  await sendResendRequest({ subject: "fixture" }, "digest-test");
  response = new Response("{}", { status: 429 });
  await assert.rejects(sendResendRequest({ subject: "fixture" }, "digest-test"), /HTTP 429/);
  response = new Response("{}");
  await assert.rejects(sendResendRequest({ subject: "fixture" }, "digest-test"), /acknowledge/);
  ReplitConnectors.prototype.proxy = async () => { throw new Error("Timed out"); };
  await assert.rejects(sendResendRequest({}, "digest-test"), /Timed out/);
});
