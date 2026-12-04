import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";

// Checks the retained documents without needing excluded source media.
const dir = "docs/hotel-film-handoff";
const json = async name => JSON.parse(await fs.readFile(`${dir}/${name}`, "utf8"));
const timeline = await json("master-timeline.json");
const manifest = await json("phone-screen-inserts.json");
const assets = await json("asset-register.json");
const report = await json("verification.json");
const master = await json("master.json");
assert.equal(timeline.room, "1212");
assert.equal(timeline.fps, 24);
assert.equal(timeline.scenes.length, 25);
assert.equal(report.brokenImages, 0);
assert.equal(report.remoteImages, 0);
assert.equal(report.horizontalOverflow, false);
let next = 0;
for (const [index, s] of timeline.scenes.entries()) {
  assert.equal(s.startFrame, next);
  assert.equal(s.endFrameExclusive - s.startFrame, s.frames);
  assert.equal(s.seconds * 24, s.frames);
  next = s.endFrameExclusive;
  for (const key of ["title", "narration", "dialogue", "caption", "visual", "reuse", "missing", "composite", "sound"]) {
    assert.equal(s[key], master.scenes[index][key], `${s.id}: stale ${key}`);
  }
  assert.ok(s.readSecondsAt140Wpm + (s.narrationOffsetSeconds || 0) <= s.seconds, `${s.id}: pacing`);
  for (const id of s.inserts) {
    assert.ok(manifest.inserts.some(i => i.id === id && i.sceneIds.includes(s.id)), `${s.id}: missing insert mapping`);
  }
}
assert.equal(next, 6480);
assert.equal(timeline.scenes.at(-1).frames, 72);
assert.equal(timeline.scenes.find(s => s.id === "17").frames, 309);
assert.equal(timeline.scenes.find(s => s.id === "17").startFrame, 4152);
assert.equal(timeline.scenes.find(s => s.id === "17").narration, "");
assert.equal(timeline.scenes.find(s => s.id === "05").narrationOffsetSeconds, 1);
assert.equal(report.lockedDialogue.staffCutFrame, 4152 + 160);
assert.equal(manifest.inserts.length, 14);
assert.equal(manifest.screens.length, 17);
for (const i of manifest.inserts) {
  assert.equal(i.classification, "MISSING_RECORDING");
  assert.equal(i.verifiedWorkingDemonstration, null);
  for (const r of i.stillReferences) assert.ok(manifest.screens.some(s => s.id === r.id && s.sourcePath === r.sourcePath));
  for (const id of i.illustrativeSources) assert.ok(assets.assets.some(a => a.id === id));
}
assert.equal(assets.assets.length, 12);
for (const a of [...assets.assets, ...assets.screens]) assert.match(a.sha256, /^[0-9a-f]{64}$/);
const html = await fs.readFile(`${dir}/illustrated-brief.html`, "utf8");
assert.equal((html.match(/<section class="scene"/g) || []).length, 25);
assert.equal((html.match(/<img src="data:image/g) || []).length, 18);
assert.ok(!/<script|<link[^>]*href="https?:|<img[^>]*src="https?:/.test(html));
for (const s of timeline.scenes) {
  assert.ok(html.includes(s.start));
  assert.ok(html.includes(s.end));
}
const text = await fs.readFile(`${dir}/editable-script.txt`, "utf8");
assert.equal((text.match(/^SCENE \d+/gm) || []).length, 25);
assert.ok(!/1213/.test(text));
const pdfText = execFileSync("pdftotext", [`${dir}/illustrated-brief.pdf`, "-"], { encoding: "utf8" });
assert.equal((pdfText.match(/SCENE \d+ •/g) || []).length, 25);
for (const marker of ["270-second master timeline", "Phone and software insert manifest", "Illustrated source atlas", "Source-media transfer checklist"]) {
  assert.ok(pdfText.includes(marker), `Missing PDF section: ${marker}`);
}
assert.ok(pdfText.includes("We'll bring them to your room."));
console.log("PASS: frame-exact 270s timeline; 25 complete scenes; 14 insert mappings; 29 hashed sources; offline illustrated documents; locked dialogue and 1s Wi-Fi silence.");
