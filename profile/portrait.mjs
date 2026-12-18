import sharp from "sharp";

// GitHub avatar, 460×460. The face is in the top-right; the left side is a laptop,
// monitors, and the forearm with the watch.
const SIZE = 40;

const lumaOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function largestComponent(mask, width, height) {
  const seen = new Uint8Array(mask.length);
  let best = [];
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index] || seen[index]) continue;
    const stack = [index];
    seen[index] = 1;
    const cells = [index];
    while (stack.length) {
      const point = stack.pop();
      const x = point % width;
      const y = (point / width) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const next = ny * width + nx;
        if (seen[next] || !mask[next]) continue;
        seen[next] = 1;
        stack.push(next);
        cells.push(next);
      }
    }
    if (cells.length > best.length) best = cells;
  }
  mask.fill(0);
  for (const index of best) mask[index] = 1;
  return best;
}

function boxBlur(source, width, height, radius) {
  const out = new Float32Array(source.length);
  const tmp = new Float32Array(source.length);
  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    for (let x = 0; x < width; x += 1) {
      sum += source[y * width + x];
      if (x >= radius) sum -= source[y * width + x - radius];
      const start = Math.max(0, x - radius + 1);
      tmp[y * width + x] = sum / (x - start + 1);
    }
  }
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = 0; y < height; y += 1) {
      sum += tmp[y * width + x];
      if (y >= radius) sum -= tmp[(y - radius) * width + x];
      const start = Math.max(0, y - radius + 1);
      out[y * width + x] = sum / (y - start + 1);
    }
  }
  return out;
}

/** 40×40 levels. 0 = empty grid. 1 = darkest hair/shirt, 7 = brightest skin. */
export async function buildPortrait(avatarPath) {
  const { data, info } = await sharp(avatarPath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const width = info.width;
  const height = info.height;
  const count = width * height;
  const tone = new Float32Array(count);
  const skin = new Uint8Array(count);
  const dark = new Uint8Array(count);
  for (let index = 0; index < count; index += 1) {
    const r = data[index * 3];
    const g = data[index * 3 + 1];
    const b = data[index * 3 + 2];
    const y = lumaOf(r, g, b);
    tone[index] = y;
    const max = Math.max(r, g, b);
    const sat = max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
    if (r > 120 && r > g + 10 && r > b + 10 && y > 55 && y < 225 && r - b < 120 && !(b > r + 8 && b > 90)) {
      skin[index] = 1;
    }
    if (y < 115 && sat < 0.48 && !(b > r + 12 && b > 70)) dark[index] = 1;
  }

  const face = skin.slice();
  const faceCells = largestComponent(face, width, height);
  let top = height;
  const upperX = [];
  for (const index of faceCells) {
    const y = (index / width) | 0;
    if (y < 150) upperX.push(index % width);
    top = Math.min(top, y);
  }
  upperX.sort((a, b) => a - b);
  const cheek = upperX[Math.floor(upperX.length * 0.08)] ?? 250;
  for (let y = 152; y < height; y += 1) {
    for (let x = 0; x < cheek + 8; x += 1) face[y * width + x] = 0;
  }

  let fx0 = width;
  let fx1 = 0;
  let fy0 = height;
  let fy1 = 0;
  for (let index = 0; index < face.length; index += 1) {
    if (!face[index]) continue;
    const x = index % width;
    const y = (index / width) | 0;
    fx0 = Math.min(fx0, x);
    fx1 = Math.max(fx1, x);
    fy0 = Math.min(fy0, y);
    fy1 = Math.max(fy1, y);
  }

  const subject = face.slice();
  let edge = [];
  for (let index = 0; index < subject.length; index += 1) if (subject[index]) edge.push(index);
  for (let step = 0; step < 26; step += 1) {
    const next = [];
    for (const point of edge) {
      const x = point % width;
      const y = (point / width) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const index = ny * width + nx;
        if (subject[index] || !dark[index]) continue;
        if (nx < fx0 - 6 || nx > fx1 + 10 || ny > fy1 + 6) continue;
        if (ny >= 148 && nx < cheek + 8) continue;
        subject[index] = 1;
        next.push(index);
      }
    }
    edge = next;
    if (!edge.length) break;
  }

  const outside = new Uint8Array(count);
  const queue = [0];
  outside[0] = 1;
  while (queue.length) {
    const point = queue.pop();
    const x = point % width;
    const y = (point / width) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const index = ny * width + nx;
      if (outside[index] || subject[index]) continue;
      outside[index] = 1;
      queue.push(index);
    }
  }
  for (let y = fy0; y < fy1 + 4; y += 1) {
    for (let x = fx0 - 4; x < fx1 + 8; x += 1) {
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const index = y * width + x;
      if (!subject[index] && !outside[index]) subject[index] = 1;
    }
  }
  for (let y = 148; y < height; y += 1) {
    for (let x = 0; x < cheek + 6; x += 1) subject[y * width + x] = 0;
  }
  largestComponent(subject, width, height);

  let hx0 = width;
  let hx1 = 0;
  let hy0 = height;
  let hy1 = 0;
  let shirtSum = 0;
  let shirtCount = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (subject[index]) {
        hx0 = Math.min(hx0, x);
        hx1 = Math.max(hx1, x);
        hy0 = Math.min(hy0, y);
        hy1 = Math.max(hy1, y);
      }
      if (y > 250 && x > 320 && tone[index] < 75) {
        shirtSum += tone[index];
        shirtCount += 1;
      }
    }
  }
  const shirtLuma = shirtCount ? shirtSum / shirtCount : 28;

  const blurred = boxBlur(tone, width, height, 12);
  const enhanced = new Float32Array(count);
  for (let index = 0; index < count; index += 1) {
    const local = tone[index] + 0.7 * (tone[index] - blurred[index]);
    enhanced[index] = Math.max(0, Math.min(255, local));
  }

  const headW = hx1 - hx0 + 1;
  const headH = hy1 - hy0 + 1;
  const targetW = 28;
  const targetH = Math.max(1, Math.round(headH * targetW / headW));
  const headGray = Buffer.alloc(headW * headH);
  const headMask = Buffer.alloc(headW * headH);
  for (let y = 0; y < headH; y += 1) {
    for (let x = 0; x < headW; x += 1) {
      const index = (hy0 + y) * width + (hx0 + x);
      const dest = y * headW + x;
      headGray[dest] = Math.round(enhanced[index]);
      headMask[dest] = subject[index] ? 255 : 0;
    }
  }
  const grayResized = await sharp(headGray, { raw: { width: headW, height: headH, channels: 1 } })
    .resize(targetW, targetH, { kernel: "lanczos3" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const maskResized = await sharp(headMask, { raw: { width: headW, height: headH, channels: 1 } })
    .resize(targetW, targetH, { kernel: "lanczos3" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const graySmall = grayResized.data;
  const maskSmall = maskResized.data;
  if (graySmall.length !== targetW * targetH || maskSmall.length !== targetW * targetH) {
    throw new Error(`Portrait resize returned ${graySmall.length} bytes, expected ${targetW * targetH}`);
  }

  const levels = new Uint8Array(SIZE * SIZE);
  const samples = [];
  const originX = Math.round((SIZE - targetW) / 2);
  const originY = 4;
  for (let y = 0; y < targetH; y += 1) {
    for (let x = 0; x < targetW; x += 1) {
      if (maskSmall[y * targetW + x] < 96) continue;
      const gy = originY + y;
      const gx = originX + x;
      if (gy < 0 || gy >= SIZE || gx < 0 || gx >= SIZE) continue;
      samples.push({ y: gy, x: gx, tone: graySmall[y * targetW + x], head: true });
    }
  }

  let chin = originY;
  for (let y = SIZE - 1; y >= originY; y -= 1) {
    let hit = 0;
    for (let x = 16; x < 24; x += 1) {
      if (samples.some((sample) => sample.y === y && sample.x === x)) hit += 1;
    }
    if (hit > 2) {
      chin = y;
      break;
    }
  }
  const neck = Math.max(originY, chin - 1);
  for (let y = neck; y < SIZE; y += 1) {
    const progress = (y - neck) / Math.max(1, SIZE - 1 - neck);
    const smooth = progress * progress * (3 - 2 * progress);
    const half = 6 + smooth * 11.5;
    const x0 = Math.max(3, Math.round(SIZE / 2 - half));
    const x1 = Math.min(SIZE - 4, Math.round(SIZE / 2 + half));
    const shade = shirtLuma * (0.9 + 0.2 * (1 - smooth));
    for (let x = x0; x <= x1; x += 1) {
      if (samples.some((sample) => sample.y === y && sample.x === x)) continue;
      samples.push({ y, x, tone: shade, head: false });
    }
  }

  const kept = samples.filter((sample) => {
    const stack = [`${sample.x},${sample.y}`];
    return true;
  });
  const present = new Uint8Array(SIZE * SIZE);
  for (const sample of kept) present[sample.y * SIZE + sample.x] = 1;
  const component = present.slice();
  largestComponent(component, SIZE, SIZE);
  const headTones = kept.filter((sample) => sample.head && component[sample.y * SIZE + sample.x]).map((sample) => sample.tone).sort((a, b) => a - b);
  const percentile = (ratio) => headTones[Math.max(0, Math.min(headTones.length - 1, Math.floor(ratio * (headTones.length - 1))))] || 0;
  const low = percentile(0.08);
  const high = percentile(0.96);
  for (const sample of kept) {
    if (!component[sample.y * SIZE + sample.x]) continue;
    if (!sample.head && sample.tone <= low + 18) {
      levels[sample.y * SIZE + sample.x] = sample.tone < shirtLuma + 10 ? 1 : 2;
      continue;
    }
    const normalized = Math.max(0, Math.min(1, (sample.tone - low) / (high - low || 1)));
    levels[sample.y * SIZE + sample.x] = 1 + Math.min(6, Math.round((normalized ** 1.05) * 6));
  }

  // Fill gaps inside the head (eyes and beard) so they stay dark crimson, not empty grid.
  const filled = levels.slice();
  const seen = new Uint8Array(levels.length);
  const flood = [0];
  seen[0] = 1;
  while (flood.length) {
    const point = flood.pop();
    const x = point % SIZE;
    const y = (point / SIZE) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
      const index = ny * SIZE + nx;
      if (seen[index] || levels[index]) continue;
      seen[index] = 1;
      flood.push(index);
    }
  }
  for (let y = 4; y <= chin; y += 1) {
    let left = SIZE;
    let right = -1;
    for (let x = 0; x < SIZE; x += 1) {
      if (!levels[y * SIZE + x]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    for (let x = left; x <= right; x += 1) {
      const index = y * SIZE + x;
      if (levels[index] || seen[index]) continue;
      filled[index] = 2;
    }
  }
  for (let pass = 0; pass < 2; pass += 1) {
    const next = filled.slice();
    for (let y = 4; y <= chin; y += 1) {
      for (let x = 1; x < SIZE - 1; x += 1) {
        const index = y * SIZE + x;
        if (filled[index]) continue;
        const near = [];
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (!dx && !dy) continue;
            const value = filled[(y + dy) * SIZE + (x + dx)];
            if (value) near.push(value);
          }
        }
        if (near.length >= 5) {
          near.sort((a, b) => a - b);
          next[index] = near[Math.floor(near.length / 2)];
        }
      }
    }
    filled.set(next);
  }
  for (let y = Math.max(4, chin - 3); y <= Math.min(SIZE - 2, chin + 3); y += 1) {
    for (let x = 14; x <= 26; x += 1) {
      const index = y * SIZE + x;
      if (filled[index]) continue;
      if (filled[(y - 1) * SIZE + x] && filled[(y + 1) * SIZE + x]) filled[index] = 2;
    }
  }
  for (let y = 4; y <= 14; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (!filled[y * SIZE + x]) continue;
      let neighbors = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
        if (filled[ny * SIZE + nx]) neighbors += 1;
      }
      if (neighbors < 2) filled[y * SIZE + x] = 0;
    }
  }
  for (let y = 4; y <= chin; y += 1) {
    let runStart = -1;
    const runs = [];
    for (let x = 0; x <= SIZE; x += 1) {
      const on = x < SIZE && filled[y * SIZE + x];
      if (on && runStart < 0) runStart = x;
      if (!on && runStart >= 0) {
        runs.push([runStart, x - 1]);
        runStart = -1;
      }
    }
    if (runs.length < 2) continue;
    const main = runs.reduce((best, run) => (run[1] - run[0] > best[1] - best[0] ? run : best), runs[0]);
    for (const run of runs) {
      if (run === main || run[0] - main[1] < 2) continue;
      for (let x = run[0]; x <= run[1]; x += 1) filled[y * SIZE + x] = 0;
    }
  }
  return [...filled];
}
