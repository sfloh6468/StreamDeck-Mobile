// Create a self-contained, printable production pack and a PDF from approved copy.
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "docs/hotel-presentation");
const spec = JSON.parse(await readFile(path.join(dir, "scenes.json"), "utf8"));
const brief = await readFile(path.join(dir, "creator-brief.md"), "utf8");
const notes = await readFile(path.join(dir, "production-notes.md"), "utf8");
const escape = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const logo = (await readFile(path.join(root, "client/public/app-logo.png"))).toString("base64");
const time = (s) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

const scenePages = spec.scenes.map((scene, i) => `
<section class="scene">
  <div class="eyebrow">SCENE ${scene.id} / 12 <span>${time(i * 15)} – ${time((i + 1) * 15)}</span></div>
  <h1>${escape(scene.title)}</h1>
  <p class="sub">${escape(scene.subtitle)}</p>
  <div class="cards">${scene.cards.map((c) => `<div>${escape(c)}</div>`).join("")}</div>
  <h2>English narration</h2><p class="voice">${escape(scene.narration)}</p>
  <h2>Visual direction</h2><p>${escape(scene.visual)}</p>
  <h2>Timing and transition</h2>
  <p>0.00–0.70s: heading reveal. 0.25–1.30s: staggered cards.
  Narration begins at 0.45s and finishes by 14.10s.
  Moving connectors and sequential card emphasis continue through the scene.
  Hold to the fifteen-second boundary${i === 11 ? " and finish with the demo call to action" : "; a soft veil introduces the next scene"}.</p>
  <h2>Reusable six-second clip prompt</h2><p class="prompt">${escape(scene.prompt)}</p>
  <footer>StreamDeck Mobile · English hotel presentation · Conceptual illustrations, not app recordings</footer>
</section>`).join("");

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>StreamDeck Mobile — Presentation creator pack</title>
<style>
@page { size:A4; margin:18mm; }
* {box-sizing:border-box}
body {font:14px/1.6 "DejaVu Sans",Arial,sans-serif;margin:0;color:#241c32;background:#eae6f0}
main {max-width:900px;margin:auto;background:white}
section {padding:44px 54px;position:relative}
.cover {min-height:900px;color:#f7f5fc;background:#171023;break-after:page}
.logo {width:92px;height:92px;margin-bottom:72px}
.eyebrow {color:#7750b3;font-size:12px;font-weight:bold;letter-spacing:1.5px}
.cover .eyebrow {color:#79e2cd}
.eyebrow span {float:right;letter-spacing:0}
h1 {font-size:34px;line-height:1.2;letter-spacing:-1px;margin:24px 0 12px}
.cover h1 {font-size:56px;max-width:600px}
.sub {font-size:18px;color:#776a88}
.cover .sub {color:#b8b1cc;max-width:540px}
.tag {display:inline-block;padding:8px 16px;margin:22px 6px 0 0;border:1px solid #6e518e;border-radius:20px;font-size:12px}
.cover .summary {margin-top:80px;max-width:570px;border-left:3px solid #79e2cd;padding-left:20px}
h2 {font-size:15px;color:#65428f;margin:24px 0 7px}
p {margin:7px 0 12px}
.cards {display:flex;gap:12px;margin:27px 0}
.cards div {flex:1;background:#f1eaf9;border-radius:10px;padding:16px 12px;color:#5e388c;font-weight:bold;font-size:12px}
.scene {min-height:1000px;break-after:page}
.voice {font-size:17px;line-height:1.7;border-left:3px solid #8b5cc4;padding:10px 18px;background:#faf8fd}
.prompt {font-size:12px;background:#f5f2f8;border-radius:10px;padding:16px}
footer {font-size:10px;color:#8c8199;margin-top:36px}
.source {break-before:page}
pre {white-space:pre-wrap;overflow-wrap:anywhere;font:11px/1.7 "DejaVu Sans",Arial,sans-serif}
@media print {body {background:white;font-size:12px}main {max-width:none}
section {padding:0}.cover {padding:25px;min-height:950px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.scene {min-height:0;padding-top:10px}h1 {font-size:29px}.voice{font-size:15px}.cards{margin:20px 0}
.cards div,.voice,.prompt {-webkit-print-color-adjust:exact;print-color-adjust:exact}h2{break-after:avoid}p{orphans:3;widows:3}}
</style></head><body><main>
<section class="cover"><img class="logo" src="data:image/png;base64,${logo}" alt="StreamDeck Mobile logo">
<div class="eyebrow">HOTEL PRESENTATION / ENGLISH MASTER</div>
<h1>A clearer<br>guest experience.</h1>
<p class="sub">The complete voiceover script, timed animation storyboard and reusable text-to-animation creator brief.</p>
<span class="tag">3:00 minutes</span><span class="tag">16:9 widescreen</span><span class="tag">1280 × 720</span>
<div class="summary">Flexible guest services and curated entertainment — with fair comparisons, qualified claims and a practical next step.</div>
<footer>Prepared for private, in-person hotel presentations. Synthetic English narration.<br>Retain essential telephony, emergency calling and life-safety systems.</footer></section>
${scenePages}
<section class="source"><div class="eyebrow">REUSABLE CREATOR BRIEF</div><pre>${escape(brief)}</pre></section>
<section class="source"><div class="eyebrow">PROVENANCE AND REPRODUCTION</div><pre>${escape(notes)}</pre></section>
</main></body></html>`;
await writeFile(path.join(dir, "creator-pack.html"), html);
await writeFile(path.join(dir, "creator-pack.txt"),
  `${spec.title}\nENGLISH MASTER · 3:00 · 16:9 · 720p\n\n${brief}\n\n` +
  spec.scenes.map((s, i) => `${s.id} | ${time(i * 15)}–${time((i + 1) * 15)} | ${s.title}\n` +
    `On screen: ${s.subtitle}\nCards: ${s.cards.join(" → ")}\n\nNARRATION\n${s.narration}\n\n` +
    `ANIMATION\n${s.visual}\n\nSIX-SECOND CLIP PROMPT\n${s.prompt}`).join("\n\n---\n\n") +
  `\n\n${notes}`);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
    (existsSync("/repl/tools/bin/chromium") ? "/repl/tools/bin/chromium" : undefined),
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.pdf({ path: path.join(dir, "creator-pack.pdf"),
    format: "A4", printBackground: true,
    margin: { top: "18mm", bottom: "18mm", left: "18mm", right: "18mm" } });
} finally {
  await browser.close();
}
console.log("Created the self-contained HTML, reusable text brief and printable PDF.");
