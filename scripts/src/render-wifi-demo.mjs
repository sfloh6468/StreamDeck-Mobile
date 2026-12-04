import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { PNG } from 'pngjs';
import QRCode from 'qrcode';

// Offline film composite only. The QR contains a demo notice, not credentials.
const dir = 'generated-artifacts/wifi-demo';
mkdirSync(dir, { recursive: true });
const input = 'attached_assets/Husband_filming_framed_sign_5f7d5509_1796396591723.mp4';
const width = 1280, height = 720, fps = 24;
const qr = PNG.sync.read(await QRCode.toBuffer('DEMO ONLY - WiFi Room 1212', {
  width: 220, margin: 4, errorCorrectionLevel: 'M',
}));
function svgPng(name, w, h, content) {
  const file = `${dir}/${name}`;
  writeFileSync(`${file}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#f7f7f3"/>${content}</svg>`);
  execFileSync('magick', ['-background', 'none', `${file}.svg`, `${file}.png`]);
  return PNG.sync.read(readFileSync(`${file}.png`));
}
function text(x, y, size, words, color = '#24333c') {
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="DejaVu Sans" font-size="${size}" fill="${color}">${words}</text>`;
}
function pasteQr(image, x, y, size) {
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const s = (Math.floor(j * qr.height / size) * qr.width + Math.floor(i * qr.width / size)) * 4;
    const d = ((j + y) * image.width + i + x) * 4;
    qr.data.copy(image.data, d, s, s + 4);
  }
}
const sign = svgPng('sign', 300, 320,
  text(150, 38, 26, 'WiFi Room 1212') +
  text(150, 287, 17, 'Scan to connect') +
  text(150, 310, 12, 'DEMONSTRATION'));
pasteQr(sign, 43, 48, 214);
const scanning = svgPng('phone-scan', 240, 480,
  `<rect width="240" height="480" fill="#18232b"/>
   <rect x="12" y="65" width="216" height="280" rx="7" fill="#ece7dd"/>
   <rect x="33" y="92" width="174" height="223" fill="#66594c"/>
   <rect x="42" y="101" width="156" height="205" fill="#fafaf6"/>
   <path d="M25 125V100H50 M190 100H215V125 M25 275V300H50 M190 300H215V275" fill="none" stroke="#71e0ad" stroke-width="4"/>
   <rect x="13" y="350" width="214" height="67" rx="12" fill="#f4f6f7"/>
   <circle cx="120" cy="451" r="19" fill="none" stroke="white" stroke-width="3"/>` +
  text(120, 36, 17, 'Scan Wi-Fi QR', '#ffffff') +
  text(120, 127, 13, 'WiFi Room 1212') +
  text(120, 375, 15, 'WiFi Room 1212') +
  text(120, 399, 13, 'Tap to connect') +
  text(120, 472, 9, 'DEMO', '#ccd3d8'));
pasteQr(scanning, 55, 140, 130);
const joining = svgPng('phone-joining', 240, 480,
  text(120, 48, 20, 'Wi-Fi') +
  `<path d="M67 135Q120 90 173 135 M83 156Q120 123 157 156 M102 177Q120 161 138 177" fill="none" stroke="#2879bd" stroke-width="8"/>
   <circle cx="120" cy="194" r="6" fill="#2879bd"/>
   <rect x="14" y="262" width="212" height="65" rx="12" fill="#e5edf3"/>` +
  text(120, 245, 20, 'WiFi Room 1212') +
  text(120, 300, 17, 'Connecting…') +
  text(120, 451, 11, 'DEMONSTRATION'));
const connected = svgPng('phone-connected', 240, 480,
  text(120, 48, 20, 'Wi-Fi') +
  `<circle cx="120" cy="162" r="48" fill="#e1f1e8"/>
   <path d="M94 162L113 181L149 143" fill="none" stroke="#287a53" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
   <rect x="14" y="262" width="212" height="65" rx="12" fill="#e1f1e8"/>` +
  text(120, 245, 20, 'WiFi Room 1212') +
  text(120, 300, 18, 'Connected', '#287a53') +
  text(120, 451, 11, 'DEMONSTRATION'));
for (const [name, img] of Object.entries({ sign, scanning, joining, connected }))
  writeFileSync(`${dir}/${name}-final.png`, PNG.sync.write(img));

function white(data, x, y) {
  const i = (y * width + x) * 3;
  return data[i] > 165 && data[i + 1] > 170 && data[i + 2] > 170 &&
    data[i] - data[i + 2] < 12 && Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) < 34;
}
function line(points) {
  const n = points.length, sy = points.reduce((s, p) => s + p[0], 0);
  const sx = points.reduce((s, p) => s + p[1], 0);
  const syy = points.reduce((s, p) => s + p[0] ** 2, 0);
  const syx = points.reduce((s, p) => s + p[0] * p[1], 0);
  const a = (n * syx - sy * sx) / (n * syy - sy * sy);
  return y => a * y + (sx - a * sy) / n;
}
function screenQuad(frame) {
  const rows = [];
  for (let y = 270; y < 435; y++) {
    const runs = [];
    let start = null;
    for (let x = 630; x <= 750; x++) {
      const lit = x < 750 && white(frame, x, y);
      if (lit && start === null) start = x;
      if (!lit && start !== null) {
        if (x - start > 18 && x - start < 85 && start > 645 && x < 745)
          runs.push({ y, lo: start, hi: x - 1 });
        start = null;
      }
    }
    runs.sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo));
    if (runs.length) rows.push(runs[0]);
  }
  if (rows.length < 45) throw new Error('Phone screen could not be tracked');
  // The bottom is hidden by the tapping hand mid-shot. Track the clear top
  // edges and preserve the screen's measured height instead of shrinking it.
  const top = rows[0].y + 1, bottom = top + 141;
  const upper = rows.filter(r => r.y > top + 3 && r.y < top + 23);
  const left = line(upper.map(r => [r.y, r.lo]));
  const right = line(upper.map(r => [r.y, r.hi]));
  const quad = [[left(top), top], [right(top), top], [right(bottom), bottom], [left(bottom), bottom]];
  if (bottom - top < 90 || bottom - top > 165) throw new Error(`Invalid phone tracking bounds: ${top}..${bottom}`);
  return quad;
}
// Solve the projective transform from destination pixels to texture UVs.
function homography(q) {
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]], a = [];
  q.forEach(([x, y], i) => {
    const [u, v] = uv[i];
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  for (let col = 0; col < 8; col++) {
    let p = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(a[r][col]) > Math.abs(a[p][col])) p = r;
    [a[col], a[p]] = [a[p], a[col]];
    const d = a[col][col];
    for (let j = col; j < 9; j++) a[col][j] /= d;
    for (let r = 0; r < 8; r++) if (r !== col) {
      const m = a[r][col];
      for (let j = col; j < 9; j++) a[r][j] -= m * a[col][j];
    }
  }
  return a.map(r => r[8]);
}
function composite(frame, original, texture, quad, preserveHands = false) {
  const h = homography(quad);
  const minX = Math.floor(Math.min(...quad.map(p => p[0]))), maxX = Math.ceil(Math.max(...quad.map(p => p[0])));
  const minY = Math.floor(Math.min(...quad.map(p => p[1]))), maxY = Math.ceil(Math.max(...quad.map(p => p[1])));
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const d = h[6] * x + h[7] * y + 1;
    const u = (h[0] * x + h[1] * y + h[2]) / d, v = (h[3] * x + h[4] * y + h[5]) / d;
    if (u < 0 || u > 1 || v < 0 || v > 1) continue;
    if (preserveHands && !white(original, x, y)) continue;
    const edge = Math.min(u, 1 - u, v, 1 - v);
    const alpha = Math.min(1, edge * 160);
    const dst = (y * width + x) * 3;
    // Area sampling prevents the small QR/text from shimmering as the phone
    // crosses pixel boundaries. Keep this independent of tracking smoothing.
    const values = [0, 0, 0];
    const offsets = preserveHands ? [-1 / 3, 0, 1 / 3] : [0];
    for (const oy of offsets) for (const ox of offsets) {
      const xx = x + ox, yy = y + oy, dd = h[6] * xx + h[7] * yy + 1;
      const uu = (h[0] * xx + h[1] * yy + h[2]) / dd;
      const vv = (h[3] * xx + h[4] * yy + h[5]) / dd;
      const fx = Math.min(texture.width - 1.001, Math.max(0, uu * (texture.width - 1)));
      const fy = Math.min(texture.height - 1.001, Math.max(0, vv * (texture.height - 1)));
      const sx = Math.floor(fx), sy = Math.floor(fy), ax = fx - sx, ay = fy - sy;
      for (let c = 0; c < 3; c++) {
        const sample = (ix, iy) => texture.data[(iy * texture.width + ix) * 4 + c];
        values[c] += sample(sx, sy) * (1 - ax) * (1 - ay) + sample(sx + 1, sy) * ax * (1 - ay) +
          sample(sx, sy + 1) * (1 - ax) * ay + sample(sx + 1, sy + 1) * ax * ay;
      }
    }
    for (let c = 0; c < 3; c++) {
      const val = values[c] / offsets.length ** 2;
      frame[dst + c] = Math.round(frame[dst + c] * (1 - alpha) + val * alpha * .94);
    }
  }
}
async function* frames() {
  const decoder = spawn('ffmpeg', ['-v', 'error', '-i', input, '-map', '0:v:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
  decoder.stderr.pipe(process.stderr);
  const done = once(decoder, 'close');
  let pending = Buffer.alloc(0);
  try {
    for await (const chunk of decoder.stdout) {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= width * height * 3) {
        const frame = pending.subarray(0, width * height * 3);
        pending = pending.subarray(width * height * 3);
        yield frame;
      }
    }
    const [code] = await done;
    if (code || pending.length) throw new Error('Incomplete video decode');
  } finally {
    if (decoder.exitCode === null) decoder.kill();
  }
}
const rawTrack = [];
for await (const frame of frames()) rawTrack.push({ frame: rawTrack.length, quad: screenQuad(frame) });
// A centered offline filter has no causal lag. Reject isolated edge-fit
// errors before smoothing; never smooth the actual hands or source footage.
function medianAt(i, corner, axis) {
  const values = [];
  for (let j = Math.max(0, i - 2); j <= Math.min(rawTrack.length - 1, i + 2); j++)
    values.push(rawTrack[j].quad[corner][axis]);
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}
const track = rawTrack.map((entry, i) => ({
  frame: i,
  quad: entry.quad.map((point, corner) => point.map((_, axis) => {
    let sum = 0, weights = 0;
    for (let j = Math.max(0, i - 15); j <= Math.min(rawTrack.length - 1, i + 15); j++) {
      const weight = Math.exp(-((j - i) ** 2) / (2 * 5 ** 2));
      sum += medianAt(j, corner, axis) * weight;
      weights += weight;
    }
    return sum / weights;
  })),
}));
const output = `${dir}/wifi-room-1212-smooth-display.mp4`;
const encoder = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-r', `${fps}`, '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output]);
encoder.stderr.pipe(process.stderr);
const encoderDone = once(encoder, 'close');
let n = 0;
try {
  for await (const original of frames()) {
    const frame = Buffer.from(original);
    const quad = track[n].quad;
    composite(frame, original, sign, [[392, 251], [502, 255], [501, 365], [392, 369]]);
    composite(frame, original, n < 84 ? scanning : n < 120 ? joining : connected, quad, true);
    if (!encoder.stdin.write(frame)) await once(encoder.stdin, 'drain');
    n++;
  }
  encoder.stdin.end();
  const [encodeCode] = await encoderDone;
  if (encodeCode || n !== 190) throw new Error(`Render incomplete: ${encodeCode}, ${n} frames`);
} finally {
  if (encoder.exitCode === null) encoder.kill();
}
writeFileSync(`${dir}/tracking-smooth.json`, JSON.stringify(track, null, 2));
console.log(`Rendered ${n} frames: ${output}`);
