// Turns the portrait cutout into a 40x40 matrix of brightness levels.
// -1 means background / empty square.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

export const GRID = 40;
export const LEVELS = 7;

export async function loadPortrait(root, photo = {}) {
  const cutout = photo.cutout ? join(root, photo.cutout) : null;
  const source = photo.source ? join(root, photo.source) : null;
  const file = cutout && existsSync(cutout) ? cutout : source;
  if (!file || !existsSync(file)) {
    return { found: false, lum: placeholder() };
  }

  let pipeline = sharp(file).rotate().ensureAlpha();
  if (photo.crop) {
    const { left, top, width, height } = photo.crop;
    pipeline = pipeline.extract({
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(width),
      height: Math.round(height),
    });
  }

  const squared = await pipeline
    .resize(GRID * 6, GRID * 6, { fit: 'cover', position: 'centre' })
    .toBuffer();

  const contrasted = await sharp(squared)
    .clahe({ width: 24, height: 24, maxSlope: 3 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { data, info } = contrasted;
  const S = 6;
  const N = GRID * S;
  const cutoff = Number(photo.alphaCutoff) || 0.42;
  const lum = new Float64Array(GRID * GRID).fill(NaN);

  for (let cy = 0; cy < GRID; cy++) {
    for (let cx = 0; cx < GRID; cx++) {
      let n = 0;
      let sum = 0;
      let alphaSum = 0;
      for (let y = cy * S; y < cy * S + S; y++) {
        for (let x = cx * S; x < cx * S + S; x++) {
          const p = (y * N + x) * 4;
          const a = data[p + 3] / 255;
          alphaSum += a;
          if (a < cutoff) continue;
          n++;
          sum += 0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2];
        }
      }
      if (n >= S * S * 0.38 && alphaSum / (S * S) >= cutoff * 0.85) {
        lum[cy * GRID + cx] = sum / n;
      }
    }
  }

  cleanEdges(lum);
  sharpen(lum, 0.55);
  return { found: true, lum };
}

function cleanEdges(lum) {
  const at = (x, y) => (x < 0 || y < 0 || x >= GRID || y >= GRID ? NaN : lum[y * GRID + x]);
  const copy = Float64Array.from(lum);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const nb = [at(x + 1, y), at(x - 1, y), at(x, y + 1), at(x, y - 1)].filter((v) => !Number.isNaN(v));
      const i = y * GRID + x;
      if (!Number.isNaN(lum[i]) && nb.length <= 1) copy[i] = NaN;
      else if (Number.isNaN(lum[i]) && nb.length === 4) copy[i] = nb.reduce((a, b) => a + b, 0) / 4;
    }
  }
  lum.set(copy);
}

function sharpen(lum, amount) {
  const copy = Float64Array.from(lum);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const i = y * GRID + x;
      if (Number.isNaN(lum[i])) continue;
      let n = 0;
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) continue;
          const v = lum[ny * GRID + nx];
          if (!Number.isNaN(v)) {
            n++;
            sum += v;
          }
        }
      }
      copy[i] = Math.min(255, Math.max(0, lum[i] + amount * (lum[i] - sum / n)));
    }
  }
  lum.set(copy);
}

export function toShades(lum, mode) {
  const sample = [...lum].filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
  const q = (p) => sample[Math.min(sample.length - 1, Math.max(0, Math.floor(p * (sample.length - 1))))] ?? 0;
  const lo = q(0.04);
  const hi = q(0.96);
  const cdf = (v) => {
    let a = 0;
    let b = sample.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (sample[m] <= v) a = m + 1;
      else b = m;
    }
    return sample.length ? a / sample.length : 0;
  };

  const out = new Array(GRID * GRID).fill(-1);
  for (let i = 0; i < lum.length; i++) {
    if (Number.isNaN(lum[i])) continue;
    const linear = Math.min(1, Math.max(0, (lum[i] - lo) / (hi - lo || 1)));
    let t = 0.58 * cdf(lum[i]) + 0.42 * linear;
    // Light mode: dark facial features take the stronger accent, with hair kept from becoming a flat block.
    // Dark mode: lift shadows so hair and beard stay visible, then let lit skin and the smile glow.
    if (mode === 'light') {
      t = Math.pow(t, 0.88);
      let level = Math.min(LEVELS - 1, Math.max(0, Math.round((1 - t) * (LEVELS - 1))));
      if (level <= 1) level = 1;
      if (level >= 6 && t > 0.12) level = 5;
      out[i] = level;
    } else {
      t = Math.pow(Math.min(1, t * 1.05), 0.78);
      let level = Math.min(LEVELS - 1, Math.max(1, Math.round(t * (LEVELS - 1))));
      out[i] = level;
    }
  }
  emphasizeFeatures(lum, out, mode);
  return out;
}

function emphasizeFeatures(lum, levels, mode) {
  const at = (x, y) => {
    if (x < 0 || y < 0 || x >= GRID || y >= GRID) return NaN;
    return lum[y * GRID + x];
  };
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const i = y * GRID + x;
      if (levels[i] < 0 || Number.isNaN(lum[i])) continue;
      let n = 0;
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const v = at(x + dx, y + dy);
          if (!Number.isNaN(v)) {
            n++;
            sum += v;
          }
        }
      }
      const delta = lum[i] - sum / n;
      // Eyes, brows, nostrils and the smile line sit darker than nearby skin.
      if (delta < -18) {
        levels[i] = mode === 'light' ? Math.min(6, levels[i] + 1) : Math.max(1, levels[i] - 1);
      } else if (delta > 16) {
        levels[i] = mode === 'light' ? Math.max(1, levels[i] - 1) : Math.min(6, levels[i] + 1);
      }
    }
  }
}

function placeholder() {
  const lum = new Float64Array(GRID * GRID).fill(NaN);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const head = Math.hypot((x - 19.5) / 9, (y - 16) / 11);
      if (head <= 1) lum[y * GRID + x] = 180 - head * 70;
    }
  }
  return lum;
}
