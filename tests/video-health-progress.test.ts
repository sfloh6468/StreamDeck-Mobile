import { test } from "node:test";
import assert from "node:assert/strict";
import { readVideoHealthProgress } from "../client/src/lib/video-health-progress";

const summary = { checked: 3, recovered: 1, stillBroken: 1, unknown: 1, results: [] };
const frame = (event: object) => `${JSON.stringify(event)}\n`;
const streamResponse = (chunks: string[]) => new Response(new ReadableStream({
  start(controller) {
    for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
    controller.close();
  },
}), { headers: { "Content-Type": "application/x-ndjson" } });

test("reports progress before completion across split and combined frames", async () => {
  const events = [
    { type: "progress", data: { checked: 0, total: 3, recovered: 0 } },
    { type: "heartbeat" },
    { type: "progress", data: { checked: 1, total: 3, recovered: 1 } },
    { type: "progress", data: { checked: 3, total: 3, recovered: 1 } },
    { type: "complete", data: summary },
  ];
  const body = events.map(frame).join("");
  // Exercise every possible two-chunk boundary, including within JSON tokens.
  for (let split = 1; split < body.length; split++) {
    const progress: unknown[] = [];
    assert.deepEqual(await readVideoHealthProgress(
      streamResponse([body.slice(0, split), body.slice(split)]), p => progress.push(p),
    ), summary);
    assert.deepEqual(progress, [events[0].data, events[2].data, events[3].data]);
  }
});

test("delivers intermediate counts while the stream is still open", async () => {
  let controller!: ReadableStreamDefaultController;
  const response = new Response(new ReadableStream({
    start(c) { controller = c; },
  }), { headers: { "Content-Type": "application/x-ndjson" } });
  let notify!: () => void;
  const seen = new Promise<void>(resolve => { notify = resolve; });
  let completed = false;
  const result = readVideoHealthProgress(response, p => {
    assert.deepEqual(p, { checked: 1, total: 3, recovered: 1 });
    notify();
  }).then(value => { completed = true; return value; });
  controller.enqueue(new TextEncoder().encode(frame({ type: "progress", data: { checked: 1, total: 3, recovered: 1 } })));
  await seen;
  assert.equal(completed, false);
  controller.enqueue(new TextEncoder().encode(frame({ type: "complete", data: summary })));
  assert.deepEqual(await result, summary);
});

test("handles zero videos and a final frame without a newline", async () => {
  const empty = { checked: 0, recovered: 0, stillBroken: 0, unknown: 0, results: [] };
  assert.deepEqual(await readVideoHealthProgress(streamResponse([
    frame({ type: "progress", data: { checked: 0, total: 0, recovered: 0 } }),
    JSON.stringify({ type: "complete", data: empty }),
  ]), () => {}), empty);
});

test("never treats errors or an interrupted stream as successful completion", async () => {
  for (const chunks of [
    [],
    [frame({ type: "progress", data: { checked: 1, total: 3, recovered: 0 } })],
  ]) {
    await assert.rejects(readVideoHealthProgress(streamResponse(chunks), () => {}), /before completion/);
  }
  await assert.rejects(readVideoHealthProgress(streamResponse([
    frame({ type: "error", message: "Retry interrupted" }),
  ]), () => {}), /Retry interrupted/);
  await assert.rejects(readVideoHealthProgress(new Response("Forbidden", { status: 403 }), () => {}), /403: Forbidden/);
  await assert.rejects(readVideoHealthProgress(Response.json(summary), () => {}), /progress is unavailable/);
  await assert.rejects(readVideoHealthProgress(streamResponse(["invalid\n"]), () => {}), SyntaxError);
});
