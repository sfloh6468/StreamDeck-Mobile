import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { execFileSync } from "node:child_process";

const out = "generated-artifacts/flow-production";
throw new Error("Historical package retired. Run node scripts/package-hotel-film-handoff.mjs for the authoritative Room 1212 master.");
const scenes = JSON.parse(await fs.readFile("docs/flow-shots.json", "utf8"));
const manifest = JSON.parse(await fs.readFile(`${out}/screen-manifest.json`, "utf8"));
if (scenes.reduce((n, s) => n + s.seconds, 0) !== 270) throw new Error("Timeline is not 270 seconds");
if (scenes.at(-1).seconds !== 3) throw new Error("Wrong closing hold");
if (manifest.errors.length || manifest.screens.length !== 17) throw new Error("Screen capture verification failed");
const guide = await fs.readFile("docs/flow-production-guide.md", "utf8");
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const format = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2,"0")}`;
await QRCode.toFile(`${out}/screens/website-qr.png`, "https://streamdecksuite.live", { width: 800, margin: 4, errorCorrectionLevel: "M" });
await fs.copyFile("client/public/app-logo.png", `${out}/screens/streamdeck-logo.png`);
await fs.copyFile("docs/flow-shots.json", `${out}/shot-list.json`);
await fs.copyFile("docs/flow-production-guide.md", `${out}/production-guide.md`);
const data = async file => `data:image/png;base64,${(await fs.readFile(`${out}/screens/${file}.png`)).toString("base64")}`;
const images = Object.fromEntries(await Promise.all([...new Set(scenes.map(s => s.screen))].map(async key => [key, await data(key)])));
let at = 0;
const timed = scenes.map(s => { const start = at; at += s.seconds; return { ...s, start, end: at }; });
const voiceover = timed.filter(s => s.narration).map(s => `[${format(s.start)}–${format(s.end)}] ${s.narration}`).join("\n\n");
await fs.writeFile(`${out}/narration-only.txt`, voiceover);
await fs.writeFile(`${out}/flow-prompts.txt`, timed.map(s =>
  `SHOT ${String(s.id).padStart(2,"0")} | ${format(s.start)}–${format(s.end)} | ${s.title}\nREFERENCE: screens/${s.screen}.png\nCAMERA: ${s.camera}\nFLOW PROMPT: ${s.prompt}\nCOMPOSITE/EDIT: ${s.edit}\nNARRATION: ${s.narration || "(music only)"}\nON-SCREEN: ${s.overlay}\n`
).join("\n------------------------------\n\n"));
const words = voiceover.replace(/\[[^\]]+\]/g, "").split(/\s+/).length;
let body = "";
for (const line of guide.split("\n")) {
  if (!line.trim()) { body += "<br>"; continue; }
  if (line.startsWith("# ")) body += `<h1>${esc(line.slice(2))}</h1>`;
  else if (line.startsWith("## ")) body += `<h2>${esc(line.slice(3))}</h2>`;
  else if (line.startsWith("### ")) body += `<h3>${esc(line.slice(4))}</h3>`;
  else body += `<p>${esc(line).replace(/\*\*(.*?)\*\*/g,"<strong>$1</strong>")}</p>`;
}
const css = `
@page {size:A4;margin:15mm}
*{box-sizing:border-box}body{margin:0;background:#f1eff6;color:#252039;font:15px/1.6 Arial,sans-serif}
main{max-width:1100px;margin:auto;padding:36px}h1{font-size:34px;line-height:1.2;color:#4c1d95}h2{margin-top:32px;color:#5b21b6}h3{margin:16px 0 8px}p{margin:7px 0;overflow-wrap:anywhere}
.cover,.chapter,.shot,.gallery{background:white;border:1px solid #ddd6ed;padding:26px;margin:0 0 24px;border-radius:12px}
.badge{font-size:12px;color:#5b21b6;font-weight:bold;letter-spacing:1px}.notice{padding:16px;background:#fff5da;border-left:4px solid #b7791f}
.shot{break-before:page}.shot-grid{display:grid;grid-template-columns:1fr 260px;gap:24px}
img{max-width:100%;object-fit:contain;border:1px solid #ddd;border-radius:8px;background:#111}
.ref{width:100%;max-height:620px}.caption{font-size:12px;color:#665f75}
blockquote{background:#f4f0ff;border-left:4px solid #7c3aed;margin:12px 0;padding:14px}
.gallery-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}.gallery-grid img{height:330px;width:100%}
@media print{body{background:white;font-size:10px}main{padding:0;max-width:none}.cover,.chapter,.shot,.gallery{border:0;border-radius:0;padding:0}
h1{font-size:27px}.shot-grid{grid-template-columns:1fr 210px;gap:18px}.ref{max-height:590px}.shot{min-height:900px}.gallery-grid{grid-template-columns:repeat(3,1fr)}.gallery-grid img{height:230px}a{color:inherit}}
`;
const shotHtml = timed.map(s => `<section class="shot" id="shot-${s.id}">
<div class="badge">SHOT ${String(s.id).padStart(2,"0")} · ${format(s.start)}–${format(s.end)} · ${s.seconds} SECONDS</div>
<h1>${esc(s.title)}</h1><div class="shot-grid"><div>
<h3>Exact English narration</h3><blockquote>${esc(s.narration || "No speech. Music tail only.")}</blockquote>
<h3>Story and action</h3><p>${esc(s.visual)}</p>
<h3>Camera and coverage</h3><p>${esc(s.camera)}</p>
<h3>Copy-ready Flow prompt</h3><blockquote>${esc(s.prompt)}</blockquote>
<h3>On-screen text — add in editing</h3><p>${esc(s.overlay)}</p>
<h3>Editing instructions and accuracy checks</h3><p>${esc(s.edit)}</p>
</div><figure><img class="ref" src="${images[s.screen]}" alt="${esc(s.screen)}">
<figcaption class="caption">${esc(s.screen)}. ${s.screen === "website-qr" ? "Functional marketing QR; not guest login." : "Actual StreamDeck interface with fictional demo data. For human scenes this is a software insert reference, not the scene's first frame."}</figcaption></figure></div></section>`).join("");
const gallery = [];
for (const screen of manifest.screens) {
  const key = path.basename(screen.file, ".png");
  gallery.push(`<figure><img src="${await data(key)}" alt="${esc(screen.description)}"><figcaption class="caption"><strong>${esc(key)}</strong><br>${esc(screen.description)}</figcaption></figure>`);
}
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>StreamDeck — Google Flow production package</title><style>${css}</style><main>
<section class="cover"><div class="badge">DETAILED DIRECTOR'S PACKAGE · ENGLISH · 4:30</div><h1>A better stay, within reach.</h1>
<p>StreamDeck Mobile — lifelike family journey, software-reference atlas and scene-by-scene Google Flow prompts.</p>
<p><strong>26 timed shots · 17 software screenshots · ${words} narration words · 3-second closing</strong></p>
<div class="notice">Production guide, not a rendered final video. Real software layout, fictional demonstration data. Landing artwork and title cards are samples. Missing live casting, WhatsApp and admin recordings are explicitly listed. No production account was signed into.</div></section>
<section class="chapter">${body}</section>
<section class="chapter"><h1>Timed storyboard and complete script</h1><p>For each shot, use the global prompt and continuity rules plus the scene prompt below. Split long scenes into short generated clips. Software inserts must retain original pixels.</p></section>
${shotHtml}<section class="gallery"><h1>Software screen atlas</h1><div class="gallery-grid">${gallery.join("")}</div></section></main></html>`;
await fs.writeFile(`${out}/illustrated-production-guide.html`, html);
await fs.writeFile(`${out}/START-HERE.txt`, `StreamDeck Mobile — Google Flow production package

Open illustrated-production-guide.html in a browser, or read the PDF.
The guide is self-contained and works offline.
Use flow-prompts.txt for copy-ready scene prompts.
Use narration-only.txt for English voiceover.
screens/ contains 17 software captures, the logo and website QR.
Screen manifest explains what was captured and what is demonstration data.
shot-list.json is the editable 26-shot timeline (270 seconds).
No final replacement video has been rendered by this package.

IMPORTANT: Captures use actual compiled UI and fictional demo data, not production records.
Player capture intentionally blocks provider playback; it is not a playback or casting proof.
Read the missing-captures and rights sections before generating the final video.
`);
const browser = await chromium.launch({ executablePath: "/repl/tools/bin/chromium", args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(`file://${path.resolve(`${out}/illustrated-production-guide.html`)}`);
  await page.evaluate(() => Promise.all(Array.from(document.images).map(i => i.decode())));
  const broken = await page.locator("img").evaluateAll(imgs => imgs.filter(i => !i.complete || !i.naturalWidth).length);
  if (broken) throw new Error(`${broken} broken images`);
  await page.pdf({ path: `${out}/illustrated-production-guide.pdf`, printBackground: true, preferCSSPageSize: true });
  await page.screenshot({ path: `${out}/guide-preview.png` });
  const qrPage = await browser.newPage();
  const qrData = await data("website-qr");
  await qrPage.setContent(`<img id="qr" src="${qrData}">`);
  const pixels = await qrPage.evaluate(async () => {
    const img = document.getElementById("qr"); await img.decode();
    const c=document.createElement("canvas");c.width=img.naturalWidth;c.height=img.naturalHeight;
    const ctx=c.getContext("2d");ctx.drawImage(img,0,0);
    return { data:Array.from(ctx.getImageData(0,0,c.width,c.height).data), width:c.width,height:c.height };
  });
  const decoded = jsQR(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height);
  if (decoded?.data !== "https://streamdecksuite.live") throw new Error("QR verification failed");
  await fs.writeFile(`${out}/verification.json`, JSON.stringify({
    durationSeconds:270,shots:26,screenshots:17,narrationWords:words,brokenImages:broken,
    qrDestination:decoded.data,closingSeconds:3,apiData:"Browser-only synthetic fixtures",
    applicationPageErrors:manifest.errors,finalVideoRendered:false
  }, null, 2));
} finally { await browser.close(); }
const files = (await fs.readdir(out)).filter(f => !f.endsWith(".zip"));
execFileSync("zip", ["-q","-r","streamdeck-google-flow-package.zip",...files], { cwd: out });
console.log(JSON.stringify({ durationSeconds:270,shots:26,screenshots:17,narrationWords:words,output:out }));
