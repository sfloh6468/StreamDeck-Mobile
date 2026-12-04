import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chromium } from "@playwright/test";

// Documents only: never renders the film, generates media or accesses hotel data.
const out = "docs/hotel-film-handoff";
const legacy = "generated-artifacts/flow-production";
const master = JSON.parse(await fs.readFile(`${out}/master.json`, "utf8"));
const brief = await fs.readFile(`${out}/production-brief.md`, "utf8");
const originalScreens = JSON.parse(await fs.readFile(`${legacy}/screen-manifest.json`, "utf8"));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clock = f => {
  const ms = Math.round(f / master.fps * 1000);
  return `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
};
const words = s => s.trim() ? s.trim().split(/\s+/).length : 0;
let frame = 0;
const scenes = master.scenes.map(s => {
  const frames = s.seconds * master.fps;
  if (!Number.isInteger(frames)) throw new Error(`Non-frame-aligned scene ${s.id}`);
  const startFrame = frame;
  frame += frames;
  const narrationWords = words(s.narration);
  return { ...s, startFrame, endFrameExclusive: frame, frames, start: clock(startFrame), end: clock(frame),
    narrationWords, readSecondsAt140Wpm: +(narrationWords * 60 / 140).toFixed(2) };
});
if (frame !== 6480 || scenes.at(-1).frames !== 72) throw new Error("Master must be 270 seconds with 3-second end card");
if (scenes.some(s => s.readSecondsAt140Wpm + (s.narrationOffsetSeconds || 0) > s.seconds)) throw new Error("Narration exceeds allocation at 140 wpm");
if (scenes.find(s => s.id === "17").narration) throw new Error("Narrator overlaps locked dialogue");

const sources = [
  ["A01", "generated-artifacts/check-in/family-check-in-softer-lobby.mp4", "Accepted check-in, softer lobby chatter and echo", "ILLUSTRATIVE_COMPOSITE"],
  ["A02", "generated-artifacts/check-in/guest-access-demo-message.mp4", "Accepted Room 1212 illustrative access-message composite, conversation plus faint piano", "ILLUSTRATIVE_COMPOSITE"],
  ["A03", "generated-artifacts/wifi-demo/wifi-scan-new-hotel-ambience.mp4", "Accepted right Wi-Fi scan with smoothed demo graphics and quiet hallway ambience", "ILLUSTRATIVE_COMPOSITE"],
  ["A04", "attached_assets/Husband_recording_sign_with_smar…_952eb4c8_1796397992800.mp4", "Approved left Entertainment & Intercom scan; preserve natural original ambience; blank graphics require compositing", "ILLUSTRATIVE_COMPOSITE"],
  ["A05", "generated-artifacts/intercom-voice/conversation-approved-hotel-ambience.mp4", "Locked husband then staff conversation with fitted supplied voices and accepted ambience", "ILLUSTRATIVE_COMPOSITE"],
  ["V01", "attached_assets/ElevenLabs_2026-12-03T14_48_54_Deep_Bass_-_Malaysian_Soul,_Bil_1796309385256.mp3", "Supplied husband voice; provenance, not a timing-compatible replacement for A05 audio", "SUPPLIED_VOICE"],
  ["V02", "attached_assets/ElevenLabs_2026-12-04T04_51_27_Roy_pvc_s50_sim75_v4_1796359923140.mp3", "Supplied staff voice; provenance, not a timing-compatible replacement for A05 audio", "SUPPLIED_VOICE"],
  ["P01", "attached_assets/09-phone-streamdeck-login_1796360256748.png", "Phone/character staging reference, not verified login software", "STILL_REFERENCE"],
  ["P02", "attached_assets/12-guest-intercom-call_1796361433760.png", "Husband original framing reference; do not substitute closer crops", "STILL_REFERENCE"],
  ["P03", "attached_assets/14-fnb-intercom-answer_1796361433760.png", "Staff original framing reference; not live intercom evidence", "STILL_REFERENCE"],
  ["Q01", `${legacy}/screens/website-qr.png`, "User-supplied marketing destination; not a guest room QR", "MARKETING_ARTWORK"],
  ["L01", `${legacy}/screens/streamdeck-logo.png`, "Existing StreamDeck logo; permissions still require approval", "MARKETING_ARTWORK"]
];
const assets = [];
for (const [id, sourcePath, description, classification] of sources) {
  const data = await fs.readFile(sourcePath);
  let technical = null;
  if (/\.(mp4|mp3)$/.test(sourcePath)) {
    technical = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries",
      "format=duration:stream=codec_type,width,height,r_frame_rate,nb_frames,sample_rate,channels",
      "-of", "json", sourcePath], { encoding: "utf8" }));
  }
  assets.push({ id, sourcePath, description, classification, bytes: data.length,
    sha256: createHash("sha256").update(data).digest("hex"), technical,
    includedInDocument: "Reference pictures only where illustrated; source media must be supplied separately",
    transferRequired: true });
}
for (const [id, expectedFrames] of [["A01", 192], ["A02", 192], ["A03", 190], ["A04", 190], ["A05", 309]]) {
  const video = assets.find(a => a.id === id).technical.streams.find(s => s.codec_type === "video");
  if (Number(video.nb_frames) !== expectedFrames || video.r_frame_rate !== "24/1") {
    throw new Error(`${id} differs from the approved frame allocation`);
  }
}
const screens = [];
for (const [i, s] of originalScreens.screens.entries()) {
  const sourcePath = `${legacy}/${s.file}`;
  const data = await fs.readFile(sourcePath);
  screens.push({ id: `S${String(i + 1).padStart(2, "0")}`, sourcePath,
    description: s.description, classification: "STILL_REFERENCE",
    verification: "Compiled UI captured with fictional browser-only fixtures; not newly verified live or end-to-end",
    insertReady: ![1, 2, 7, 8].includes(i),
    limitation: [1, 2, 7, 8].includes(i)
      ? "Historical room text is superseded. Recapture Room 1212; do not use these pixels as a final demo insert."
      : i === 12 ? "Provider blocked: button/layout only, no successful playback evidence."
      : "Still appearance reference only; record actual interactions before claiming working behavior.",
    sha256: createHash("sha256").update(data).digest("hex") });
}
const requests = [
  ["R01", ["02", "19"], "Access, expiry, branding and service destinations", [], "Record authorized staff creating a fictional Room 1212 stay, setting explicit expiry and reviewing permitted branding/service destinations. Show role boundaries; no live data mutations.", "Separate real test setup; manager/supervisor roles; password masked; no production hotel access."],
  ["R02", ["03"], "Manual pass sharing", ["S03"], "Record reception manually preparing/sharing a fictional pass with consent, or providing a printed slip. A02 remains explicitly illustrative until replaced.", "Use a test recipient; do not imply auto-send. Historical S03 is not WhatsApp."],
  ["R03", ["05"], "Wi-Fi scan and join", [], "Capture actual right-sign scan and demo-network joining only if replacing the accepted simulated A03. Otherwise retain demonstration qualification.", "Authorized non-hotel test network; hide SSID secrets and QR credentials; record OS/network configuration."],
  ["R04", ["06"], "Left-sign scan opens room browser", ["S02"], "Capture camera scanning the Entertainment & Intercom sign and opening Room 1212 sign-in. Room context only; no automatic authentication.", "Correct test room QR, safe demo host, actual camera/browser recording; historical S02 must be recaptured."],
  ["R05", ["07"], "Guest-name and stay-password login", ["S02", "S03"], "Record Room 1212, Alex, masked demo password, Sign in tap and success. Demonstrate valid stay access without bypassing authentication.", "Fictional hotel/stay; non-usable credentials in deliverables; no PMS last-name path."],
  ["R06", ["08"], "Three landing slides in order", ["S04", "S05", "S06"], "Record the actual continuous slideshow: welcome, dining, services, five seconds each, then portal arrival. Retain app transitions inside the fifteen seconds.", "Approved or explicitly fictional hotel artwork; no invented offers. A still montage is not working slideshow evidence."],
  ["R07", ["09"], "Branded mobile home", ["S07", "S14"], "Record portal arrival, logo/slogan, actual configured languages and service cards. S14 desktop is overview only; use mobile layout for phone.", "Fictional brand/demo configuration. No claim of a separate slogan editor."],
  ["R08", ["10"], "Languages, category, library and search", ["S07", "S10", "S11", "S12"], "Record English selection, Documentary category, library browsing, query entry and filtered result as real transitions.", "Cleared fictional sample art, no implied thirty-title inventory or unsupported languages."],
  ["R09", ["11"], "Successful playback and external handoff", ["S13"], "Record an authorized video playing successfully, actual TV Casting tap, and YouTube opening. S13 may supply link-position reference only.", "Provider embedding and commercial permissions; S13 blocked/error area cannot prove playback."],
  ["R10", ["12", "13"], "Actual room-TV connection", [], "Record actual YouTube controls, available cast/TV-code pairing method, correct Room 1212 television result, room isolation and disconnect/sign-out procedure.", "Log exact phone OS/browser, TV/device, provider, network and test date. No universal/native casting or checkout unpair promise."],
  ["R11", ["14"], "Housekeeping contact confirmation", ["S07", "S08", "S09"], "Record Housekeeping tap, fictional Alex/Room 1212 confirmation and prepared handoff. No password enters contact text.", "Historical room-bearing contact screenshots require recapture; do not paint over fixture data."],
  ["R12", ["15"], "WhatsApp draft, edit and Send", ["S09"], "Record real WhatsApp draft with Alex/Room 1212, guest typing towel request and separate Send to an approved test recipient.", "Hide private contacts/notifications. Handoff is not sent/delivered; never fabricate ticks or fulfillment status."],
  ["R13", ["16", "17"], "Configured F&B intercom", [], "Capture actual configured F&B link, service/browser permissions, routing and a connection between two approved demo endpoints. Record both sides and disconnection.", "No supplied working call UI exists; P01–P03/A05 are illustrative. Document separate service, devices and configuration; no emergency-call replacement."],
  ["R14", ["19"], "Manager library maintenance", ["S15", "S16", "S17"], "Record selecting the fictional hotel, library and add-video form with the appropriate authorized role. Demonstrate only safe test actions.", "Layout stills are not backend evidence; URL validity is not content licensing; availability checks are advisory."]
];
const inserts = requests.map(([id, sceneIds, interaction, screenIds, recordingRequired, safety]) => ({
  id, sceneIds, interaction, classification: "MISSING_RECORDING",
  stillReferences: screenIds.map(id => ({ id, sourcePath: screens.find(s => s.id === id).sourcePath })),
  illustrativeSources: id === "R02" ? ["A02"] : id === "R03" ? ["A03"] : id === "R04" ? ["A04"] : id === "R13" ? ["P01", "P02", "P03", "A05"] : [],
  verifiedWorkingDemonstration: null, recordingRequired, safety,
  compositing: "Follow C1–C8. Real portrait screen pixels, bezel-contained perspective track, temporally stable corners, hands above insert and matched reflections. Separate full-screen insert for detail; never crop approved character footage.",
  evidenceRequired: "Capture filename/checksum, test date/operator, actual configuration, observed result, privacy/rights sign-off; no working-demo label before approval."
}));
for (const s of scenes) for (const id of s.inserts) {
  if (!inserts.find(r => r.id === id && r.sceneIds.includes(s.id))) throw new Error(`Unmapped interaction ${s.id}/${id}`);
}
const manifest = { room: master.room, capturedSourceAt: originalScreens.capturedAt,
  definitions: { STILL_REFERENCE: "Fictional fixture compiled UI or staging picture, not an interaction recording",
    ILLUSTRATIVE_COMPOSITE: "Accepted storytelling/graphic composite, not proof of software success",
    MISSING_RECORDING: "Required real capture not supplied",
    VERIFIED_WORKING_DEMONSTRATION: "Reserved for actual tested recordings with evidence; none supplied" },
  inserts, screens };
await fs.writeFile(`${out}/master-timeline.json`, JSON.stringify({ ...master, scenes }, null, 2) + "\n");
await fs.writeFile(`${out}/phone-screen-inserts.json`, JSON.stringify(manifest, null, 2) + "\n");
await fs.writeFile(`${out}/asset-register.json`, JSON.stringify({ assets, screens,
  rejectedSources: ["fnb-conversation-cutaway.mp4", "husband-speaking-close-reference.png", "fnb-speaking-close-reference.png", "husband-speaking-voice-delayed.mp4", "husband-orders-fnb-replies-delayed.mp4"],
  rejectedReason: "Rejected cutaway/close crops or superseded timing. Reuse A05 only, not these alternate edits." }, null, 2) + "\n");
const csv = rows => rows.map(r => r.map(v => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n") + "\n";
await fs.writeFile(`${out}/phone-screen-inserts.csv`, csv([
  ["ID", "Scenes", "Interaction", "Status", "Still sources", "Illustrative sources", "Required real recording", "Safety", "Compositing", "Verified working recording"],
  ...inserts.map(r => [r.id, r.sceneIds.join("; "), r.interaction, r.classification,
    r.stillReferences.map(s => `${s.id}: ${s.sourcePath}`).join("; "), r.illustrativeSources.join("; "),
    r.recordingRequired, r.safety, r.compositing, "NONE SUPPLIED"])
]));
await fs.writeFile(`${out}/master-timeline.csv`, csv([
  ["Scene", "Start", "End exclusive", "Start frame", "End frame exclusive", "Frames", "Seconds", "Title"],
  ...scenes.map(s => [s.id, s.start, s.end, s.startFrame, s.endFrameExclusive, s.frames, s.seconds, s.title])
]));
const script = scenes.map(s => [
  `SCENE ${s.id} | ${s.start}–${s.end} | ${s.seconds}s | frames [${s.startFrame}, ${s.endFrameExclusive})`,
  s.title, `NARRATOR: ${s.narration || "(None)"}`, `CHARACTER DIALOGUE:\n${s.dialogue || "(None)"}`,
  `EDITORIAL ON-SCREEN COPY: ${s.caption}`, `VISUAL: ${s.visual}`, `REUSE: ${s.reuse}`,
  `MISSING: ${s.missing}`, `SOFTWARE INSERTS: ${s.inserts.join(", ") || "None"}`,
  `COMPOSITING: ${s.composite}`, `SOUND: ${s.sound}`,
  `PACING: ${s.narrationWords} narrator words; ${s.readSecondsAt140Wpm}s at 140 wpm; narrator onset scene +${s.narrationOffsetSeconds || 0}s; timing estimate only.`
].join("\n")).join("\n\n----------------------------------------\n\n");
await fs.writeFile(`${out}/editable-script.txt`, `${brief}\n\n# COMPLETE TIMED SCRIPT\n\n${script}\n`);
await fs.writeFile(`${out}/narration-only.txt`, scenes.filter(s => s.narration)
  .map(s => `[${s.start}–${s.end}] ${s.narration}`).join("\n\n") + "\n\n[02:53.000–03:05.875] NO NARRATOR. Preserve accepted husband/staff dialogue.\n[04:27.000–04:30.000] NO SPEECH.\n");
await fs.writeFile(`${out}/character-dialogue.txt`, `LOCKED: A05 embedded audio; raw supplied voices are provenance only.\nMaster 02:53.000–03:05.875. Staff cut 02:59.667 (rounded).\n${scenes.find(s => s.id === "17").dialogue}\n\nPunctuation/case editorial; accepted audio controls. Do not regenerate, retime or normalize. Keep original framing, quiet setting-specific ambience and silent opening second.\n`);

// Embed only approved room-correct images. Historical room-bearing screens stay
// in the manifest for traceability but must not become demonstration pictures.
const atlas = [];
for (const id of ["S04", "S05", "S06", "S07", "S10", "S11", "S12", "S13", "S14", "S15", "S16", "S17"]) {
  const s = screens.find(s => s.id === id);
  atlas.push({ id, caption: `${s.description}. STILL REFERENCE. ${s.limitation}`,
    uri: `data:image/png;base64,${(await fs.readFile(s.sourcePath)).toString("base64")}` });
}
for (const [id, seconds] of [["A01", 2], ["A02", 2], ["A03", 2], ["A04", 2], ["A05", 2], ["A05", 9]]) {
  const a = assets.find(a => a.id === id);
  const jpg = execFileSync("ffmpeg", ["-v", "error", "-ss", String(seconds), "-i", a.sourcePath,
    "-frames:v", "1", "-vf", "scale=960:-1", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"]);
  atlas.push({ id: `${id} @ ${seconds}s`, caption: `${a.description}. Frame extracted for this document; full original framing preserved. Not software verification.`,
    uri: `data:image/jpeg;base64,${jpg.toString("base64")}` });
}
const inline = text => esc(text).replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>");
const markdown = text => text.split("\n").map(line => {
  if (line.startsWith("# ")) return `<h1>${inline(line.slice(2))}</h1>`;
  if (line.startsWith("## ")) return `<h2>${inline(line.slice(3))}</h2>`;
  if (line.startsWith("- ")) return `<p class="bullet">• ${inline(line.slice(2))}</p>`;
  return line.trim() ? `<p>${inline(line)}</p>` : "";
}).join("\n");
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>StreamDeck Mobile — authoritative 4:30 film handoff</title><link rel="icon" href="data:,"><style>
*{box-sizing:border-box}body{margin:0;background:#eae8ed;color:#252235;font:16px/1.5 Arial,sans-serif}
main{max-width:1080px;margin:auto;background:white;padding:48px}h1{font-size:34px;line-height:1.15;color:#402c6a}
h2{font-size:23px;line-height:1.25;margin-top:32px;color:#402c6a}h3{font-size:16px;color:#402c6a;margin-bottom:5px}
p{margin:9px 0}code{font-size:.87em;overflow-wrap:anywhere}.bullet{padding-left:18px;text-indent:-14px}
.badge{color:#684b98;font-weight:bold;font-size:13px;letter-spacing:.06em}.notice{background:#f0eaf8;padding:18px;border-left:4px solid #684b98}
nav a{display:inline-block;margin:6px 18px 6px 0;color:#402c6a}.scene{padding:22px 0;border-top:3px solid #684b98;break-before:page}
.scene h1{font-size:27px}.meta{color:#625e70}.field{margin:13px 0}.field strong{display:block;color:#402c6a}
blockquote{background:#f5f2f8;padding:14px;margin:12px 0;white-space:pre-line}.manifest{border-top:1px solid #bbb;padding:12px 0;break-inside:avoid}
.atlas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px}figure{margin:0;break-inside:avoid}
img{display:block;max-width:100%;height:auto;max-height:500px;object-fit:contain;object-position:left top}figcaption{font-size:13px;margin:9px 0 24px}
table{border-collapse:collapse;width:100%;font-size:12px}th,td{text-align:left;padding:7px;border-bottom:1px solid #ddd}
.asset-path{overflow-wrap:anywhere;font-size:13px}@page{size:A4;margin:15mm}
@media print{body{background:white;font-size:10pt;line-height:1.35}main{padding:0;max-width:none}h1{font-size:25pt}h2{break-after:avoid;font-size:17pt}nav{display:none}.scene{padding-top:10px}.scene h1{font-size:22pt}.field{margin:9px 0}blockquote{padding:10px}.atlas{gap:14px}img{max-height:340px}figcaption{font-size:9pt}.chapter{break-before:page}p,blockquote{orphans:3;widows:3}}
</style></head><body><main><div class="badge">PROFESSIONAL PRODUCTION HANDOFF • CONTROLLING PLAN</div>
<nav><a href="#brief">Brief and continuity</a><a href="#timeline">270-second timeline</a><a href="#script">Complete script</a><a href="#inserts">Insert manifest</a><a href="#atlas">Reference atlas</a><a href="#assets">Asset transfer</a></nav>
<div class="notice">Production instructions, not a rendered film. Room 1212 • approved twin beds • exact accepted dialogue. No new working software recordings are claimed.</div>
<section id="brief">${markdown(brief)}</section>
<section class="chapter" id="timeline"><h1>270-second master timeline</h1><p>24 fps • 6480 frames • frame end exclusive. Decimal time rounded to milliseconds; integer frames control.</p>
<table><thead><tr><th>Scene</th><th>Start–end</th><th>Seconds</th><th>Frames</th><th>Action</th></tr></thead><tbody>
${scenes.map(s => `<tr><td>${s.id}</td><td>${s.start}–${s.end}</td><td>${s.seconds}</td><td>${s.startFrame}–${s.endFrameExclusive}</td><td>${esc(s.title)}</td></tr>`).join("")}
</tbody></table></section><section class="chapter" id="script"><h1>Complete timed script</h1>
<p>Narration, character dialogue and editorial caption copy are separate layers. Timed transcription subtitles must follow the final actual performance.</p></section>
${scenes.map(s => `<section class="scene"><div class="badge">SCENE ${s.id} • ${s.start}–${s.end} • ${s.seconds}s</div><h1>${esc(s.title)}</h1>
<p class="meta">Frames [${s.startFrame}, ${s.endFrameExclusive}) • ${s.narrationWords} narrator words • ${s.readSecondsAt140Wpm}s estimated at 140 wpm • narrator onset +${s.narrationOffsetSeconds || 0}s</p>
<h3>English narrator</h3><blockquote>${esc(s.narration || "None — no narrator.")}</blockquote>
<h3>Character dialogue</h3><blockquote>${esc(s.dialogue || "None.")}</blockquote>
${[["Editorial on-screen copy", s.caption], ["Visual / direction", s.visual], ["Approved reuse / references", s.reuse],
["Missing coverage / proof", s.missing], ["Software recording IDs", s.inserts.join(", ") || "None"],
["Exact compositing direction", s.composite], ["Sound treatment", s.sound]].map(([label, value]) => `<div class="field"><strong>${label}</strong>${esc(value)}</div>`).join("")}</section>`).join("")}
<section class="chapter" id="inserts"><h1>Phone and software insert manifest</h1><p>No verified working recordings supplied. Every interaction below is a capture requirement, not a claim of newly tested behavior.</p>
${inserts.map(r => `<article class="manifest"><h2>${r.id} — ${esc(r.interaction)}</h2><p>Scenes ${r.sceneIds.join(", ")} • <strong>${r.classification}</strong></p>
<p><strong>Still sources:</strong> ${r.stillReferences.map(s => `${s.id}: <span class="asset-path">${esc(s.sourcePath)}</span>`).join("; ") || "None supplied"}</p>
<p><strong>Illustrative sources:</strong> ${r.illustrativeSources.join(", ") || "None"}</p><p><strong>Required:</strong> ${esc(r.recordingRequired)}</p><p>${esc(r.safety)}</p><p>${esc(r.compositing)}</p><p>${esc(r.evidenceRequired)}</p></article>`).join("")}</section>
<section class="chapter" id="atlas"><h1>Illustrated source atlas</h1><p>Historical room-bearing screenshots are excluded from the pictures; use the Room 1212 recapture requirements instead. Phone UI plates below remain still layout references.</p>
<div class="atlas">${atlas.map(a => `<figure><h3>${esc(a.id)}</h3><img src="${a.uri}" alt="${esc(a.id)}"><figcaption>${esc(a.caption)}</figcaption></figure>`).join("")}</div></section>
<section class="chapter" id="assets"><h1>Source-media transfer checklist</h1><p>Supply these sources separately; videos and voices are not embedded in this document. Exact hashes and technical measurements are in asset-register.json. No earlier delayed/cropped/cutaway edits are approved substitutes.</p>
${assets.map(a => `<article class="manifest"><h3>${a.id} — ${esc(a.description)}</h3><p class="asset-path">${esc(a.sourcePath)}</p><p>${esc(a.classification)}${a.technical ? ` • ${a.technical.format.duration}s` : ""}</p><p class="asset-path">SHA-256: ${a.sha256}</p></article>`).join("")}
<h2>All screen references</h2>${screens.map(s => `<p class="asset-path"><strong>${s.id}</strong> ${esc(s.sourcePath)}<br>${esc(s.limitation)}</p>`).join("")}</section></main></body></html>`;
await fs.writeFile(`${out}/illustrated-brief.html`, html);
const browser = await chromium.launch({ executablePath: "/repl/tools/bin/chromium", args: ["--no-sandbox"] });
let documentChecks;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(`file://${path.resolve(`${out}/illustrated-brief.html`)}`);
  await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
  documentChecks = await page.evaluate(() => ({
    images: document.images.length,
    brokenImages: [...document.images].filter(i => !i.naturalWidth).length,
    remoteImages: [...document.images].filter(i => !i.src.startsWith("data:")).length,
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
    sceneCount: document.querySelectorAll(".scene").length,
    manifestCount: document.querySelectorAll("#inserts .manifest").length
  }));
  if (documentChecks.brokenImages || documentChecks.remoteImages || documentChecks.horizontalOverflow) throw new Error("Document visual checks failed");
  await page.pdf({ path: `${out}/illustrated-brief.pdf`, printBackground: true, preferCSSPageSize: true });
  await fs.mkdir("generated-artifacts/handoff-check", { recursive: true });
  await page.screenshot({ path: "generated-artifacts/handoff-check/brief-preview.jpg", type: "jpeg" });
  await page.locator(".scene").nth(16).screenshot({ path: "generated-artifacts/handoff-check/dialogue-preview.jpg", type: "jpeg" });
} finally { await browser.close(); }
const report = { totalFrames: frame, fps: master.fps, totalSeconds: frame / master.fps,
  closingFrames: scenes.at(-1).frames, sceneCount: scenes.length,
  narratorWords: scenes.reduce((n, s) => n + s.narrationWords, 0),
  pacing: scenes.map(s => ({ scene: s.id, seconds: s.seconds, words: s.narrationWords,
    narratorOffsetSeconds: s.narrationOffsetSeconds || 0, estimatedReadSecondsAt140Wpm: s.readSecondsAt140Wpm })),
  lockedDialogue: { seconds: 12.875, frames: 309, masterStartFrame: 4152, staffCutFrame: 4312, masterEndExclusive: 4461 },
  sourceFilesReadAndHashed: assets.length + screens.length, ...documentChecks,
  noNewMediaGeneration: true, noHotelDataAccess: true, verifiedWorkingRecordings: 0,
  limitations: ["Narration feasibility is word-count based, not a recorded timed read.",
    "Source media inspected through metadata, frames, scripts and supplied-voice local transcription; no claim of phoneme-level lip-sync.",
    "Software screenshots were not newly verified as live working behavior.",
    "Final film, final subtitles, missing recordings, rights clearance and destination live check remain maker approval gates, not handoff deliverables."] };
await fs.writeFile(`${out}/verification.json`, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
