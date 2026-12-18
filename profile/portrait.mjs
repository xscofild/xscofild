import sharp from "sharp";

// Crop of profile/avatar.jpg (3024×2305): hair through upper chest, face large.
const CROP = { left: 790, top: 36, width: 740, height: 740 };

function keepLargest(levels) {
  const size = 40;
  const seen = new Uint8Array(size * size);
  let best = [];
  for (let index = 0; index < levels.length; index += 1) {
    if (!levels[index] || seen[index]) continue;
    const stack = [index];
    seen[index] = 1;
    const cells = [index];
    while (stack.length) {
      const point = stack.pop();
      const x = point % size;
      const y = (point / size) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const next = ny * size + nx;
        if (seen[next] || !levels[next]) continue;
        seen[next] = 1;
        stack.push(next);
        cells.push(next);
      }
    }
    if (cells.length > best.length) best = cells;
  }
  const out = levels.slice();
  const keep = new Set(best);
  for (let index = 0; index < out.length; index += 1) {
    if (!keep.has(index)) out[index] = 0;
  }
  return out;
}

/** 40×40 levels. 0 = empty grid cell. 1 = darkest subject, 7 = brightest skin. */
export async function buildPortrait(avatarPath) {
  const work = 280;
  const { data } = await sharp(avatarPath)
    .extract(CROP)
    .resize(work, work, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const luma = new Float32Array(work * work);
  const red = new Uint8Array(work * work);
  const green = new Uint8Array(work * work);
  const blue = new Uint8Array(work * work);
  for (let index = 0; index < work * work; index += 1) {
    red[index] = data[index * 3];
    green[index] = data[index * 3 + 1];
    blue[index] = data[index * 3 + 2];
    luma[index] = 0.2126 * red[index] + 0.7152 * green[index] + 0.0722 * blue[index];
  }

  const blocksBackground = (index) => {
    const y = luma[index];
    const r = red[index];
    const g = green[index];
    const b = blue[index];
    const skin = r > 145 && r > g + 16 && r > b + 22 && y > 70 && y < 205 && (r - b) < 100;
    const dark = y < 72 && !(b > r + 10 && b > 110);
    return skin || dark;
  };

  const background = new Uint8Array(work * work);
  const queue = [];
  const seed = (index) => {
    if (background[index] || blocksBackground(index)) return;
    const y = luma[index];
    const r = red[index];
    const g = green[index];
    const b = blue[index];
    if ((y > 128 && (r - g) < 48) || y > 168 || (b > r + 10 && b > 110)) {
      background[index] = 1;
      queue.push(index);
    }
  };
  for (let x = 0; x < work; x += 1) {
    seed(x);
    seed((work - 1) * work + x);
  }
  for (let y = 0; y < work; y += 1) {
    seed(y * work);
    seed(y * work + work - 1);
  }
  for (let y = 0; y < work; y += 1) {
    for (let x = (work * 0.72) | 0; x < work; x += 1) seed(y * work + x);
  }
  while (queue.length) {
    const index = queue.pop();
    const x = index % work;
    const y = (index / work) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= work || ny >= work) continue;
      const next = ny * work + nx;
      if (background[next] || blocksBackground(next)) continue;
      const tone = luma[next];
      const r = red[next];
      const g = green[next];
      const b = blue[next];
      if ((tone > 118 && (r - g) < 55) || tone > 158 || (b > r + 8 && b > 100)) {
        background[next] = 1;
        queue.push(next);
      }
    }
  }

  const foreground = new Uint8Array(work * work);
  for (let index = 0; index < foreground.length; index += 1) foreground[index] = background[index] ? 0 : 1;
  for (let pass = 0; pass < 2; pass += 1) {
    const next = foreground.slice();
    for (let y = 2; y < work - 2; y += 1) {
      for (let x = 2; x < work - 2; x += 1) {
        const index = y * work + x;
        if (foreground[index]) continue;
        let around = 0;
        for (let dy = -2; dy <= 2; dy += 1) {
          for (let dx = -2; dx <= 2; dx += 1) {
            if (foreground[(y + dy) * work + (x + dx)]) around += 1;
          }
        }
        if (around >= 18) next[index] = 1;
      }
    }
    foreground.set(next);
  }

  const factor = 7;
  const size = 40;
  const coverage = new Float32Array(size * size);
  const tone = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let count = 0;
      let sum = 0;
      for (let dy = 0; dy < factor; dy += 1) {
        for (let dx = 0; dx < factor; dx += 1) {
          const index = (y * factor + dy) * work + (x * factor + dx);
          if (foreground[index]) {
            count += 1;
            sum += luma[index];
          }
        }
      }
      coverage[y * size + x] = count / (factor * factor);
      tone[y * size + x] = count ? sum / count : 0;
    }
  }

  const values = [];
  for (let index = 0; index < coverage.length; index += 1) {
    if (coverage[index] > 0.4) values.push(tone[index]);
  }
  values.sort((a, b) => a - b);
  const percentile = (ratio) => values[Math.max(0, Math.min(values.length - 1, Math.floor(ratio * (values.length - 1))))] || 0;
  const low = percentile(0.03);
  const high = percentile(0.88);
  const levels = new Uint8Array(size * size);
  for (let index = 0; index < levels.length; index += 1) {
    if (coverage[index] <= 0.4) continue;
    const curved = Math.max(0, Math.min(1, (tone[index] - low) / (high - low || 1))) ** 0.78;
    levels[index] = 1 + Math.min(6, Math.round(curved * 6));
  }
  return [...centerPortrait(keepLargest(levels))];
}

/** Drop the wall pixels above the hair, then seat the head in the middle of the grid. */
function centerPortrait(levels) {
  const size = 40;
  const grid = Uint8Array.from(levels);

  let hairTop = 0;
  for (let y = 0; y < 20; y += 1) {
    let run = 0;
    let best = 0;
    for (let x = 0; x < size; x += 1) {
      const value = grid[y * size + x];
      if (value >= 1 && value <= 3) {
        run += 1;
        best = Math.max(best, run);
      } else {
        run = 0;
      }
    }
    if (best >= 8) {
      hairTop = y;
      break;
    }
  }
  for (let y = 0; y < hairTop; y += 1) {
    for (let x = 0; x < size; x += 1) grid[y * size + x] = 0;
  }
  for (let y = hairTop; y < hairTop + 6; y += 1) {
    const dark = [];
    for (let x = 0; x < size; x += 1) {
      const value = grid[y * size + x];
      if (value >= 1 && value <= 3) dark.push(x);
    }
    if (!dark.length) continue;
    const left = dark[0];
    const right = dark[dark.length - 1];
    for (let x = 0; x < size; x += 1) {
      const value = grid[y * size + x];
      if (value >= 4 && (x < left - 1 || x > right + 1)) grid[y * size + x] = 0;
    }
  }

  let top = size;
  let left = size;
  let right = -1;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (grid[y * size + x]) top = Math.min(top, y);
    }
  }
  for (let y = top; y < Math.min(size, top + 18); y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!grid[y * size + x]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  const shiftX = Math.round((size - 1 - (right - left)) / 2 - left);
  const shiftY = 4 - top;
  const placed = new Uint8Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const value = grid[y * size + x];
      if (!value) continue;
      const nx = x + shiftX;
      const ny = y + shiftY;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      placed[ny * size + nx] = value;
    }
  }

  for (let y = 0; y < 12; y += 1) {
    let edgeLeft = -1;
    let edgeRight = -1;
    for (let x = 0; x < size; x += 1) {
      if (!placed[y * size + x]) continue;
      if (edgeLeft < 0) edgeLeft = x;
      edgeRight = x;
    }
    if (edgeLeft < 0) continue;
    if (placed[y * size + edgeLeft] >= 4) placed[y * size + edgeLeft] = 0;
    if (edgeRight !== edgeLeft && placed[y * size + edgeRight] >= 4) placed[y * size + edgeRight] = 0;
  }

  let headLeft = size;
  let headRight = -1;
  let headTop = size;
  for (let y = 0; y < 24; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!placed[y * size + x]) continue;
      headLeft = Math.min(headLeft, x);
      headRight = Math.max(headRight, x);
      headTop = Math.min(headTop, y);
    }
  }
  const nudgeX = headRight >= 0 ? Math.round((size - 1 - (headRight - headLeft)) / 2 - headLeft) : 0;
  const nudgeY = 4 - headTop;
  if (nudgeX || nudgeY) {
    const nudged = new Uint8Array(size * size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const value = placed[y * size + x];
        if (!value) continue;
        const nx = x + nudgeX;
        const ny = y + nudgeY;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        nudged[ny * size + nx] = value;
      }
    }
    placed.set(nudged);
  }

  const seen = new Uint8Array(size * size);
  let best = [];
  for (let index = 0; index < placed.length; index += 1) {
    if (!placed[index] || seen[index]) continue;
    const stack = [index];
    seen[index] = 1;
    const cells = [index];
    while (stack.length) {
      const point = stack.pop();
      const x = point % size;
      const y = (point / size) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const next = ny * size + nx;
        if (seen[next] || !placed[next]) continue;
        seen[next] = 1;
        stack.push(next);
        cells.push(next);
      }
    }
    if (cells.length > best.length) best = cells;
  }
  const keep = new Set(best);
  for (let index = 0; index < placed.length; index += 1) {
    if (!keep.has(index)) placed[index] = 0;
  }
  return placed;
}
