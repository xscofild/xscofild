import sharp from "sharp";

// GitHub avatar is 460×460. The face sits in the top-right; the left side is a laptop and monitors.
const CROP = { left: 170, top: 0, width: 290, height: 290 };
const WORK = 280;
const SIZE = 40;

const lumaOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const satOf = (r, g, b) => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
};

const isSkin = (r, g, b) => {
  const tone = lumaOf(r, g, b);
  if (b > r + 6 && b > 80) return false;
  if (satOf(r, g, b) > 0.62 && b > 70 && r < b + 30) return false;
  return r > 112 && r > g + 8 && r > b + 8 && tone > 48 && tone < 230 && r - b < 135;
};

const isDark = (r, g, b) => {
  const tone = lumaOf(r, g, b);
  if (b > r + 10 && b > 60) return false;
  return tone < 112 && satOf(r, g, b) < 0.55;
};

function components(mask, width) {
  const seen = new Uint8Array(mask.length);
  const found = [];
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index] || seen[index]) continue;
    const stack = [index];
    seen[index] = 1;
    const cells = [index];
    let minX = index % width;
    let maxX = minX;
    let minY = (index / width) | 0;
    let maxY = minY;
    while (stack.length) {
      const point = stack.pop();
      const x = point % width;
      const y = (point / width) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= width) continue;
        const next = ny * width + nx;
        if (seen[next] || !mask[next]) continue;
        seen[next] = 1;
        stack.push(next);
        cells.push(next);
        minX = Math.min(minX, nx);
        maxX = Math.max(maxX, nx);
        minY = Math.min(minY, ny);
        maxY = Math.max(maxY, ny);
      }
    }
    found.push({ cells, minX, maxX, minY, maxY, n: cells.length });
  }
  return found;
}

function keepLargest(mask, width) {
  let best = [];
  const seen = new Uint8Array(mask.length);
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
        if (nx < 0 || ny < 0 || nx >= width || ny >= width) continue;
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
}

/** Seat the head in the middle of the 40×40 grid and drop isolated background specks. */
function placePortrait(levels) {
  const grid = Uint8Array.from(levels);
  for (let pass = 0; pass < 2; pass += 1) {
    const next = grid.slice();
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        if (!grid[y * SIZE + x]) continue;
        let neighbors = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
          if (grid[ny * SIZE + nx]) neighbors += 1;
        }
        const whisker = y < 16 && neighbors === 1 && (x === 0 || !grid[y * SIZE + x - 1]);
        if (neighbors < 1 || whisker || (y < 12 && neighbors < 2)) next[y * SIZE + x] = 0;
      }
    }
    grid.set(next);
  }

  let top = SIZE;
  let left = SIZE;
  let right = -1;
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (grid[y * SIZE + x]) top = Math.min(top, y);
    }
  }
  const headBottom = Math.min(SIZE, top + 22);
  for (let y = top; y < headBottom; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (!grid[y * SIZE + x]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  const shiftX = right >= 0 ? Math.round((SIZE - 1 - (right - left)) / 2 - left) : 0;
  const shiftY = 4 - top;
  const placed = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const value = grid[y * SIZE + x];
      if (!value) continue;
      const nx = x + shiftX;
      const ny = y + shiftY;
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
      placed[ny * SIZE + nx] = value;
    }
  }
  return placed;
}

/** 40×40 levels. 0 = empty grid cell. 1 = darkest subject, 7 = brightest skin. */
export async function buildPortrait(avatarPath) {
  const { data } = await sharp(avatarPath)
    .extract(CROP)
    .resize(WORK, WORK, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const red = new Uint8Array(WORK * WORK);
  const green = new Uint8Array(WORK * WORK);
  const blue = new Uint8Array(WORK * WORK);
  const tone = new Float32Array(WORK * WORK);
  const skin = new Uint8Array(WORK * WORK);
  for (let index = 0; index < WORK * WORK; index += 1) {
    red[index] = data[index * 3];
    green[index] = data[index * 3 + 1];
    blue[index] = data[index * 3 + 2];
    tone[index] = lumaOf(red[index], green[index], blue[index]);
    if (isSkin(red[index], green[index], blue[index])) skin[index] = 1;
  }

  const face = components(skin, WORK)
    .filter((entry) => entry.minY < WORK * 0.45 && entry.maxY < WORK * 0.85 && entry.n > 1500)
    .sort((a, b) => b.n - a.n)[0];
  if (!face) throw new Error("Could not find a face in profile/avatar.jpg");

  const subject = new Uint8Array(WORK * WORK);
  for (const index of face.cells) subject[index] = 1;

  let top = WORK;
  for (const index of face.cells) top = Math.min(top, (index / WORK) | 0);
  const rowLeft = [];
  for (let y = top + 42; y < top + 68; y += 1) {
    for (let x = 0; x < WORK; x += 1) {
      if (subject[y * WORK + x]) {
        rowLeft.push(x);
        break;
      }
    }
  }
  rowLeft.sort((a, b) => a - b);
  const cheekLeft = rowLeft[Math.floor(rowLeft.length * 0.75)] ?? 80;
  const cutX = cheekLeft - 2;
  const cutY = top + 56;
  for (let y = cutY; y < WORK; y += 1) {
    const runs = [];
    let start = -1;
    for (let x = 0; x <= WORK; x += 1) {
      const on = x < WORK && subject[y * WORK + x];
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        runs.push([start, x - 1]);
        start = -1;
      }
    }
    for (let index = 0; index < runs.length; index += 1) {
      const [runLeft, runRight] = runs[index];
      const next = runs[index + 1];
      const detached = next && next[0] - runRight > 8;
      if (runRight < cutX || (detached && runRight < cheekLeft + 40 && y > cutY + 50)) {
        for (let x = runLeft; x <= runRight; x += 1) subject[y * WORK + x] = 0;
      }
    }
  }

  let fx0 = WORK;
  let fx1 = 0;
  let fy0 = WORK;
  let fy1 = 0;
  for (let index = 0; index < subject.length; index += 1) {
    if (!subject[index]) continue;
    const x = index % WORK;
    const y = (index / WORK) | 0;
    fx0 = Math.min(fx0, x);
    fx1 = Math.max(fx1, x);
    fy0 = Math.min(fy0, y);
    fy1 = Math.max(fy1, y);
  }
  const faceWidth = fx1 - fx0;
  const centerX = (fx0 + fx1) / 2;
  const mouthY = fy0 + (fy1 - fy0) * 0.58;

  const outside = new Uint8Array(WORK * WORK);
  const queue = [];
  const markOutside = (index) => {
    if (outside[index] || subject[index]) return;
    outside[index] = 1;
    queue.push(index);
  };
  for (let x = 0; x < WORK; x += 1) {
    markOutside(x);
    markOutside((WORK - 1) * WORK + x);
  }
  for (let y = 0; y < WORK; y += 1) {
    markOutside(y * WORK);
    markOutside(y * WORK + WORK - 1);
  }
  while (queue.length) {
    const point = queue.pop();
    const x = point % WORK;
    const y = (point / WORK) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= WORK || ny >= WORK) continue;
      markOutside(ny * WORK + nx);
    }
  }
  for (let y = fy0; y < mouthY; y += 1) {
    for (let x = fx0 + 6; x < fx1 - 6; x += 1) {
      const index = y * WORK + x;
      if (!subject[index] && !outside[index]) subject[index] = 1;
    }
  }

  let edge = [];
  for (let index = 0; index < subject.length; index += 1) if (subject[index]) edge.push(index);
  for (let step = 0; step < 36; step += 1) {
    const next = [];
    for (const point of edge) {
      const x = point % WORK;
      const y = (point / WORK) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= WORK || ny >= WORK) continue;
        const index = ny * WORK + nx;
        if (subject[index] || !isDark(red[index], green[index], blue[index])) continue;
        if (nx < fx0 - 2 || nx > fx1 + 6) continue;
        if (ny > fy1 + 8) continue;
        if (nx < cutX && ny > cutY - 10) continue;
        subject[index] = 1;
        next.push(index);
      }
    }
    edge = next;
    if (!edge.length) break;
  }

  for (let y = fy1 - 2; y < Math.min(WORK, fy1 + 28); y += 1) {
    const progress = Math.max(0, (y - fy1) / 28);
    const x0 = Math.round(centerX - faceWidth * 0.04);
    const x1 = Math.round(centerX + faceWidth * (0.12 + progress * 0.16));
    for (let x = x0; x <= x1; x += 1) {
      if (x < 0 || x >= WORK) continue;
      const index = y * WORK + x;
      if (isDark(red[index], green[index], blue[index])) subject[index] = 1;
    }
  }

  const closed = subject.slice();
  for (let y = 0; y < WORK; y += 1) {
    for (let x = 0; x < WORK; x += 1) {
      if (subject[y * WORK + x]) continue;
      if (y > mouthY + 6 || x < fx0 - 8 || x > fx1 + 4) continue;
      let near = 0;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const ny = y + dy;
          const nx = x + dx;
          if (nx < 0 || ny < 0 || nx >= WORK || ny >= WORK) continue;
          if (subject[ny * WORK + nx]) near += 1;
        }
      }
      if (near >= 8 && lumaOf(red[y * WORK + x], green[y * WORK + x], blue[y * WORK + x]) < 160) {
        closed[y * WORK + x] = 1;
      }
    }
  }
  subject.set(closed);
  for (let y = top + 128; y < WORK; y += 1) {
    for (let x = 0; x < cheekLeft + 40; x += 1) subject[y * WORK + x] = 0;
  }
  for (let y = Math.max(0, fy1 - 16); y < WORK; y += 1) {
    for (let x = 0; x < cheekLeft + 32; x += 1) subject[y * WORK + x] = 0;
  }
  for (let y = cutY; y < fy1 - 16; y += 1) {
    for (let x = 0; x < cutX; x += 1) subject[y * WORK + x] = 0;
  }
  keepLargest(subject, WORK);

  const factor = WORK / SIZE;
  const coverage = new Float32Array(SIZE * SIZE);
  const cellTone = new Float32Array(SIZE * SIZE);
  for (let gy = 0; gy < SIZE; gy += 1) {
    for (let gx = 0; gx < SIZE; gx += 1) {
      let count = 0;
      let sum = 0;
      const x0 = Math.floor(gx * factor);
      const y0 = Math.floor(gy * factor);
      const x1 = Math.floor((gx + 1) * factor);
      const y1 = Math.floor((gy + 1) * factor);
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const index = y * WORK + x;
          if (!subject[index]) continue;
          count += 1;
          sum += tone[index];
        }
      }
      const area = (x1 - x0) * (y1 - y0);
      coverage[gy * SIZE + gx] = count / area;
      cellTone[gy * SIZE + gx] = count ? sum / count : 0;
    }
  }

  const values = [];
  for (let index = 0; index < coverage.length; index += 1) {
    if (coverage[index] > 0.42) values.push(cellTone[index]);
  }
  values.sort((a, b) => a - b);
  const percentile = (ratio) => values[Math.max(0, Math.min(values.length - 1, Math.floor(ratio * (values.length - 1))))] || 0;
  const low = percentile(0.06);
  const high = percentile(0.92);
  const levels = new Uint8Array(SIZE * SIZE);
  for (let index = 0; index < levels.length; index += 1) {
    if (coverage[index] <= 0.42) continue;
    const normalized = Math.max(0, Math.min(1, (cellTone[index] - low) / (high - low || 1)));
    levels[index] = 1 + Math.min(6, Math.round((normalized ** 0.92) * 6));
  }
  return [...placePortrait(levels)];
}
