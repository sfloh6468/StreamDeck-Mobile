import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const dir = 'generated-artifacts/check-in';
const input = `${dir}/guest-access-lobby-conversation-faint-piano.mp4`;
const output = `${dir}/guest-access-demo-message.mp4`;
const W = 1280, H = 720, frameBytes = W * H * 3;
const text = (y, size, value, color = '#263d39', weight = 'normal') =>
  `<text x="160" y="${y}" text-anchor="middle" font-family="DejaVu Sans" font-weight="${weight}" font-size="${size}" fill="${color}">${value}</text>`;
writeFileSync(`${dir}/guest-access-message.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="620">
  <rect width="320" height="620" fill="#e7ece6"/>
  <rect width="320" height="62" fill="#24564b"/>
  ${text(40, 25, 'Guest access', '#ffffff')}
  ${text(93, 16, 'HOTEL RECEPTION')}
  <rect x="12" y="110" width="296" height="440" rx="16" fill="#ffffff"/>
  ${text(147, 23, 'Welcome to your stay', '#24564b', 'bold')}
  ${text(188, 29, 'Room 1212', '#24564b', 'bold')}
  ${text(232, 21, 'Your entertainment')}
  ${text(260, 21, 'access is ready.')}
  ${text(304, 20, 'Scan the')}
  ${text(333, 22, 'Entertainment &amp;', '#24564b', 'bold')}
  ${text(363, 22, 'Intercom QR', '#24564b', 'bold')}
  ${text(391, 20, 'beside your TV,')}
  ${text(429, 19, 'then sign in using the')}
  ${text(455, 19, 'guest name and password')}
  ${text(481, 19, 'provided at reception.')}
  ${text(584, 18, 'DEMO MESSAGE', '#53675f')}
  </svg>`);
execFileSync('magick', [`${dir}/guest-access-message.svg`, `${dir}/guest-access-message.png`]);
const texture = PNG.sync.read(readFileSync(`${dir}/guest-access-message.png`));

async function* frames() {
  const child = spawn('ffmpeg', ['-v', 'error', '-i', input, '-map', '0:v:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
  child.stderr.pipe(process.stderr);
  const done = once(child, 'close');
  let pending = Buffer.alloc(0);
  try {
    for await (const chunk of child.stdout) {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= frameBytes) {
        const frame = pending.subarray(0, frameBytes);
        pending = pending.subarray(frameBytes);
        yield frame;
      }
    }
    const [code] = await done;
    if (code || pending.length) throw new Error('Incomplete video decode');
  } finally {
    if (child.exitCode === null) child.kill();
  }
}
function isScreen(frame, x, y) {
  const i = (y * W + x) * 3, r = frame[i], g = frame[i + 1], b = frame[i + 2];
  return r > 65 && r < 205 && b > 65 && b - r > -6 &&
    Math.max(r, g, b) - Math.min(r, g, b) < 26;
}
function detect(frame) {
  // Flood fill from the stable center: black bezel isolates the gray display
  // from the marble counter, clothing and warm skin around it.
  let seed;
  for (let y = 440; y <= 460 && !seed; y++) for (let x = 625; x <= 640; x++)
    if (isScreen(frame, x, y)) { seed = [x, y]; break; }
  if (!seed) throw new Error('Cannot locate phone screen');
  const stack = [seed], visited = new Set(), points = [];
  while (stack.length) {
    const [x, y] = stack.pop(), key = y * W + x;
    if (x < 575 || x > 700 || y < 380 || y > 530 || visited.has(key)) continue;
    visited.add(key);
    if (!isScreen(frame, x, y)) continue;
    points.push([x, y]);
    stack.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]);
  }
  if (points.length < 2500 || points.length > 9500) throw new Error(`Invalid screen area: ${points.length}`);
  const extreme = f => points.reduce((best, p) => f(p) > f(best) ? p : best);
  return [
    extreme(([x, y]) => -x - y), extreme(([x, y]) => x - y),
    extreme(([x, y]) => x + y), extreme(([x, y]) => y - x),
  ];
}
function transform(q) {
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
const raw = [];
for await (const frame of frames()) raw.push(detect(frame));
if (raw.length !== 192) throw new Error(`Unexpected frame count: ${raw.length}`);
const smooth = raw.map((q, i) => q.map((p, corner) => p.map((_, axis) => {
  let sum = 0, total = 0;
  for (let j = Math.max(0, i - 12); j <= Math.min(raw.length - 1, i + 12); j++) {
    const neighborhood = raw.slice(Math.max(0, j - 2), Math.min(raw.length, j + 3))
      .map(quad => quad[corner][axis]).sort((a, b) => a - b);
    const w = Math.exp(-((j - i) ** 2) / 32);
    sum += neighborhood[Math.floor(neighborhood.length / 2)] * w;
    total += w;
  }
  return sum / total;
})));
const rendered = `${dir}/guest-access-message-picture.mp4`;
const encoder = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', '24', '-i', 'pipe:0',
  '-an', '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p', rendered]);
encoder.stderr.pipe(process.stderr);
const done = once(encoder, 'close');
let n = 0;
try {
  for await (const original of frames()) {
    const frame = Buffer.from(original), q = smooth[n], h = transform(q);
    const x0 = Math.floor(Math.min(...q.map(p => p[0]))), x1 = Math.ceil(Math.max(...q.map(p => p[0])));
    const y0 = Math.floor(Math.min(...q.map(p => p[1]))), y1 = Math.ceil(Math.max(...q.map(p => p[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!isScreen(original, x, y)) continue;
      const d = h[6] * x + h[7] * y + 1;
      const u = (h[0] * x + h[1] * y + h[2]) / d, v = (h[3] * x + h[4] * y + h[5]) / d;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const colors = [0, 0, 0], offsets = [-1 / 3, 0, 1 / 3];
      for (const oy of offsets) for (const ox of offsets) {
        const xx = x + ox, yy = y + oy, dd = h[6] * xx + h[7] * yy + 1;
        const uu = (h[0] * xx + h[1] * yy + h[2]) / dd, vv = (h[3] * xx + h[4] * yy + h[5]) / dd;
        const tx = Math.max(0, Math.min(texture.width - 1.001, uu * (texture.width - 1)));
        const ty = Math.max(0, Math.min(texture.height - 1.001, vv * (texture.height - 1)));
        const sx = Math.floor(tx), sy = Math.floor(ty), ax = tx - sx, ay = ty - sy;
        for (let c = 0; c < 3; c++) {
          const p = (dx, dy) => texture.data[((sy + dy) * texture.width + sx + dx) * 4 + c];
          colors[c] += p(0, 0) * (1 - ax) * (1 - ay) + p(1, 0) * ax * (1 - ay) +
            p(0, 1) * (1 - ax) * ay + p(1, 1) * ax * ay;
        }
      }
      const alpha = Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 150);
      const dst = (y * W + x) * 3;
      for (let c = 0; c < 3; c++) frame[dst + c] = Math.round(original[dst + c] * (1 - alpha) + colors[c] / 9 * .82 * alpha);
    }
    if (!encoder.stdin.write(frame)) await once(encoder.stdin, 'drain');
    n++;
  }
  encoder.stdin.end();
  const [code] = await done;
  if (code) throw new Error(`Video encode failed: ${code}`);
} finally {
  if (encoder.exitCode === null) encoder.kill();
}
// Copy the accepted conversation/piano audio without another audio encode.
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', rendered, '-i', input, '-map', '0:v:0', '-map', '1:a:0',
  '-c', 'copy', '-t', '8', '-movflags', '+faststart', output]);
writeFileSync(`${dir}/guest-access-tracking.json`, JSON.stringify({ raw, smooth }));
console.log(`Rendered ${n} frames: ${output}`);
