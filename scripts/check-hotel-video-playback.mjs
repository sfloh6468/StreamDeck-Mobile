// Local-only offline-player smoke test. No public upload or app routes.
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const film = path.join(root, "docs/hotel-presentation/streamdeck-hotel-presentation-720p.mp4");
const out = path.join(root, "generated-artifacts/hotel-presentation");
await mkdir(out, { recursive: true });
const size = statSync(film).size;
const server = createServer((req, res) => {
  if (req.url === "/film") {
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
      return;
    }
    res.writeHead(range ? 206 : 200, {
      "Content-Type": "video/mp4", "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
    });
    createReadStream(film, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><meta charset="utf-8"><title>Private playback check</title>
      <style>body{margin:0;background:#100d1c}video{display:block;width:1280px;height:720px}</style>
      <video id="v" src="/film" muted playsinline preload="auto"></video></html>`);
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
    (existsSync("/repl/tools/bin/chromium") ? "/repl/tools/bin/chromium" : undefined),
  headless: true, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.querySelector("video").readyState >= 2);
  const metadata = await page.evaluate(() => {
    const v = document.querySelector("video");
    return { duration: v.duration, width: v.videoWidth, height: v.videoHeight,
      error: v.error?.message ?? null };
  });
  if (metadata.duration !== 180 || metadata.width !== 1280 || metadata.height !== 720 || metadata.error)
    throw new Error(JSON.stringify(metadata));
  for (const [label, at] of [["opening", 8], ["comparison", 68], ["closing", 178]]) {
    await page.evaluate((at) => new Promise((resolve) => {
      const v = document.querySelector("video");
      v.addEventListener("seeked", resolve, { once: true });
      v.currentTime = at;
    }), at);
    await page.screenshot({ path: path.join(out, `playback-${label}.jpg`), type: "jpeg", quality: 90 });
  }
  await page.evaluate(async () => {
    const v = document.querySelector("video");
    v.currentTime = 0; v.playbackRate = 16; await v.play();
  });
  await page.waitForFunction(() => document.querySelector("video").ended, null, { timeout: 60000 });
  const final = await page.evaluate(() => {
    const v = document.querySelector("video");
    return { ended: v.ended, currentTime: v.currentTime,
      decodedFrames: v.getVideoPlaybackQuality().totalVideoFrames,
      error: v.error?.message ?? null };
  });
  if (errors.length || final.error || !final.ended) throw new Error(JSON.stringify({ errors, final }));
  const report = { metadata, playback: final, javascriptErrors: errors,
    method: "Local HTTP range playback, three seeks, and start-to-end playback at 16x, muted. Audio checked separately with FFmpeg." };
  await writeFile(path.join(root, "docs/hotel-presentation/browser-playback.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(report);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
