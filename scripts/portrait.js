/**
 * portrait.js — turns the current LinkedIn profile photo into assets/portrait.webp
 * (duotone + screen-print dots, 640x640). The original photo is never stored.
 *
 * Library use:  await updatePortrait(url)   -> true when the file was rewritten
 * CLI:          node scripts/portrait.js <https-url | local-file>
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const OUT = path.join(__dirname, '..', 'assets', 'portrait.webp');
const SIZE = 640;
const CELL = 6;
const LO = [8, 16, 60];
const HI = [150, 238, 255];
const MAX_BYTES = 6 * 1024 * 1024;

function allowedPhotoUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === 'licdn.com' || u.hostname.endsWith('.licdn.com'));
  } catch { return false; }
}

async function download(url) {
  if (!allowedPhotoUrl(url)) throw new Error('photo URL must be https on licdn.com');
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`photo download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('photo too large');
  return buf;
}

async function render(buffer) {
  const { data } = await sharp(buffer)
    .rotate()
    .resize(SIZE, SIZE, { fit: 'cover', position: 'attention' })
    .modulate({ brightness: 1.05 })
    .linear(1.3, -22)
    .blur(0.8)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const lum = (i) => (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
  const tone = (l) => Math.pow(Math.min(1, Math.max(0, (l - 0.05) / 0.85)), 0.7);
  const out = Buffer.alloc(SIZE * SIZE * 4);
  for (let p = 0; p < SIZE * SIZE; p++) {
    const t = tone(lum(p * 3));
    for (let k = 0; k < 3; k++) out[p * 4 + k] = Math.round(LO[k] + (HI[k] - LO[k]) * t);
    out[p * 4 + 3] = 255;
  }
  // Dark dots that grow in the shadows (screen-print look).
  for (let cy = 0; cy < SIZE; cy += CELL) {
    for (let cx = 0; cx < SIZE; cx += CELL) {
      let sum = 0; let n = 0;
      for (let dy = 0; dy < CELL; dy += 2) for (let dx = 0; dx < CELL; dx += 2) { sum += lum(((cy + dy) * SIZE + cx + dx) * 3); n++; }
      const r = CELL * 0.55 * Math.sqrt(1 - tone(sum / n));
      if (r < 0.5) continue;
      const mx = cx + CELL / 2; const my = cy + CELL / 2;
      for (let y = Math.max(0, Math.floor(my - r)); y <= Math.min(SIZE - 1, Math.ceil(my + r)); y++) {
        for (let x = Math.max(0, Math.floor(mx - r)); x <= Math.min(SIZE - 1, Math.ceil(mx + r)); x++) {
          const d = Math.hypot(x + 0.5 - mx, y + 0.5 - my);
          if (d > r) continue;
          const a = d > r - 1 ? r - d : 1; // soft edge
          const q = (y * SIZE + x) * 4;
          out[q] = Math.round(out[q] * (1 - 0.85 * a) + 4 * 0.85 * a);
          out[q + 1] = Math.round(out[q + 1] * (1 - 0.85 * a) + 8 * 0.85 * a);
          out[q + 2] = Math.round(out[q + 2] * (1 - 0.85 * a) + 28 * 0.85 * a);
        }
      }
    }
  }
  return sharp(out, { raw: { width: SIZE, height: SIZE, channels: 4 } }).webp({ quality: 50 }).toBuffer();
}

async function updatePortrait(source) {
  if (!source) return false;
  const input = /^https:/.test(source) ? await download(source) : fs.readFileSync(source);
  const webp = await render(input);
  if (webp.length < 5000 || webp.length > 160 * 1024) throw new Error(`unexpected portrait size: ${webp.length}`);
  const previous = fs.existsSync(OUT) ? fs.readFileSync(OUT) : null;
  if (previous && previous.equals(webp)) return false;
  fs.writeFileSync(OUT, webp);
  return true;
}

module.exports = { updatePortrait, allowedPhotoUrl };

if (require.main === module) {
  updatePortrait(process.argv[2]).then(
    (changed) => console.log(changed ? 'portrait updated' : 'portrait unchanged'),
    (e) => { console.error(`portrait not updated: ${e.message}`); process.exit(1); },
  );
}
