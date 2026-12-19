import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as si from 'simple-icons';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(ROOT, '..');
const CARDS = path.join(ROOT, 'cards');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const dataFile = path.join(ROOT, 'data', 'github.json');

/* ───────────── theme ───────────── */
const hex2 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + hex2(a).map((v, i) => Math.round(v + (hex2(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const ramp7 = s => Array.from({ length: 7 }, (_, i) => {
  const p = (i / 6) * 4, k = Math.min(3, Math.floor(p));
  return mix(s[k], s[k + 1], p - k);
});
const THEMES = {
  light: { id: 'light', card: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', sub: '#7A5E5A', tile: '#F6EAE3',
    sh: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'], acc: '#E1141A' },
  dark: { id: 'dark', card: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', sub: '#A98F8B', tile: '#1B0F10',
    sh: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'], acc: '#FF5A5E' },
};
for (const t of Object.values(THEMES)) t.sh7 = ramp7(t.sh);

const PORTRAIT = {
  dark: ['#321018', '#52121B', '#811622', '#B72A36', '#E14B55', '#F47B83', '#FFC1B9'],
  light: ['#8B101A', '#A62832', '#C64D55', '#DC797D', '#E9A1A2', '#F4C0BC', '#F9DBD2'],
};

/* ───────────── helpers ───────────── */
const E = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f2 = n => String(+n.toFixed(2));
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const shortHash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 7);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtD = iso => { const d = new Date(iso + 'T00:00:00Z'); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`; };
const num = n => Number(n).toLocaleString('en-US');
const wrap = (s, max) => { const out = []; let line = ''; for (const w of s.split(' ')) { if ((line + ' ' + w).trim().length > max) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); } if (line) out.push(line); return out; };

/* ───────────── fonts (subset per card) ───────────── */
const FONT = {
  400: fs.readFileSync(path.join(REPO, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2')),
  700: fs.readFileSync(path.join(REPO, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2')),
};
const fontCache = new Map();
async function fontCss(chars) {
  const text = [...chars].sort().join('');
  if (!fontCache.has(text)) {
    const faces = [];
    for (const w of [400, 700]) {
      const buf = await subsetFont(FONT[w], text, { targetFormat: 'woff2' });
      faces.push(`@font-face{font-family:JB;font-weight:${w};src:url(data:font/woff2;base64,${buf.toString('base64')}) format('woff2')}`);
    }
    fontCache.set(text, faces.join(''));
  }
  return fontCache.get(text);
}

/* ───────────── animation engine ─────────────
   Every animated element gets keyframes on an ABSOLUTE timeline (seconds → %),
   so a loop is: build (ripple) → hold → clear → repeat, with no cycle drift. */
const HID = { pop: 'opacity:0;transform:scale(.2)', drop: 'opacity:0;transform:translateY(-34px)', flip: 'opacity:0;transform:scaleX(0)', fade: 'opacity:0', slide: 'opacity:0;transform:translateX(-16px)' };
const SHW = { pop: 'opacity:1;transform:scale(1)', drop: 'opacity:1;transform:translateY(0)', flip: 'opacity:1;transform:scaleX(1)', fade: 'opacity:1', slide: 'opacity:1;transform:translateX(0)' };

class Card {
  constructor(w, h, T, dur, label) { Object.assign(this, { w, h, T, dur, label }); this.kf = new Map(); this.chars = new Set('0123456789 .$'); this.parts = []; this.n = 0; }
  K(stages) {
    const clean = stages.filter((s, i) => i === 0 || s[0] > stages[i - 1][0] || s[1] !== stages[i - 1][1]);
    const key = JSON.stringify(clean);
    if (!this.kf.has(key)) this.kf.set(key, 'k' + this.n++);
    return 'a ' + this.kf.get(key);
  }
  anim(kind, d, ca) {
    const T = this.dur; ca ??= Math.min(T * 0.78 + d * 0.1, T - 1.3);
    const len = kind === 'fade' ? 0.55 : 0.45;
    return this.K([[0, HID[kind]], [d, HID[kind]], [d + len, SHW[kind]], [ca, SHW[kind]], [ca + 0.5, HID[kind]]]);
  }
  raw(s) { this.parts.push(s); }
  rect(x, y, w, h, o = {}) {
    this.raw(`<rect${o.cls ? ` class="${o.cls}"` : ''} x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}"${o.rx ? ` rx="${o.rx}"` : ''} fill="${o.fill ?? 'none'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw ?? 1}"` : ''}${o.style ? ` style="${o.style}"` : ''}/>`);
  }
  text(x, y, s, o = {}) {
    for (const ch of String(s)) this.chars.add(ch);
    this.raw(`<text${o.cls ? ` class="${o.cls}"` : ''} x="${f2(x)}" y="${f2(y)}" font-size="${o.size ?? 16}" font-weight="${o.bold ? 700 : 400}" fill="${o.fill ?? this.T.text}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}>${E(s)}</text>`);
  }
  chrome() { this.rect(1, 1, this.w - 2, this.h - 2, { rx: 18, fill: this.T.card, stroke: this.T.border, sw: 2 }); }
  title(cmd, d = 0.05) { this.text(48, 52, '$', { size: 20, bold: true, fill: this.T.acc, cls: this.anim('fade', d) }); this.text(76, 52, cmd, { size: 20, bold: true, cls: this.anim('fade', d) }); }
  sampleTag(sample) { if (!sample) return; this.rect(this.w - 190, 36, 12, 12, { rx: 3, fill: this.T.sh[2] }); this.text(this.w - 48, 48, 'Sample data', { size: 15, fill: this.T.sub, anchor: 'end' }); }
  async finish() {
    const T = this.T;
    let css = await fontCss(this.chars);
    css += `:root{--on:${T.sh[4]}}text{font-family:JB,'JetBrains Mono',ui-monospace,Menlo,Consolas,monospace}`;
    css += `.a{animation-duration:${this.dur}s;animation-iteration-count:infinite;animation-timing-function:ease-out;transform-box:fill-box;transform-origin:center}`;
    for (const [key, name] of this.kf) {
      const st = JSON.parse(key); const last = st[st.length - 1];
      const body = st.map(([t, s]) => `${f2((t / this.dur) * 100)}%{${s}}`).join('') + `100%{${last[1]}}`;
      css += `@keyframes ${name}{${body}}.${name}{animation-name:${name}}`;
    }
    css += '@media (prefers-reduced-motion:reduce){.a{animation:none!important;opacity:1!important;transform:none!important}}';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${E(this.label)}"><title>${E(this.label)}</title><style>${css}</style>${this.parts.join('')}</svg>`;
  }
}

/* ───────────── data ───────────── */
function sampleData() {
  const r = rng(42), days = [], today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const start = new Date(today); start.setUTCDate(start.getUTCDate() - 364 - start.getUTCDay());
  let run = 0;
  for (let d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    const wk = d.getUTCDay() % 6 === 0; run = r() < 0.08 ? 0 : run;
    const on = r() > (wk ? 0.55 : 0.18);
    days.push({ date: d.toISOString().slice(0, 10), count: on ? 1 + Math.floor(r() * r() * 14) : 0 });
  }
  for (let i = 120; i < 168; i++) days[i].count = Math.max(1, days[i].count);
  const weeks = []; for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return {
    stats: { commits: 1284, prs: 96, issues: 41, stars: 27, repos: 18 },
    languages: [{ name: 'Java', size: 5800 }, { name: 'JavaScript', size: 1700 }, { name: 'Shell', size: 900 }, { name: 'SQL', size: 700 }, { name: 'HTML', size: 500 }, { name: 'Other', size: 400 }],
    calendar: { total: days.reduce((a, d) => a + d.count, 0), weeks },
  };
}

function adaptGithub(raw) {
  const days = (raw.calendar?.days || []).map(d => ({ date: d.date, count: d.count ?? d.contributionCount ?? 0 }));
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return {
    stats: {
      commits: raw.totals?.commits ?? 0,
      prs: raw.totals?.pullRequests ?? 0,
      issues: raw.totals?.issues ?? 0,
      stars: raw.totals?.stars ?? 0,
      repos: raw.totals?.repos ?? 0,
    },
    languages: (raw.languages || []).map(l => ({ name: l.name, size: l.bytes ?? l.size ?? 0 })),
    calendar: { total: raw.calendar?.totalContributions ?? raw.totals?.contributions ?? 0, weeks },
  };
}

const real = fs.existsSync(dataFile);
const DATA = real ? adaptGithub(JSON.parse(fs.readFileSync(dataFile, 'utf8'))) : sampleData();
const SAMPLE = !real;

function streaks(days) {
  let best = { len: 0, s: 0, e: -1 }, cur = 0, st = 0;
  days.forEach((d, i) => { if (d.count > 0) { if (!cur) st = i; cur++; if (cur > best.len) best = { len: cur, s: st, e: i }; } else cur = 0; });
  let i = days.length - 1; if (i >= 0 && days[i].count === 0) i--;
  const e = i; let len = 0; while (i >= 0 && days[i].count > 0) { len++; i--; }
  return { best, current: { len, s: i + 1, e } };
}

/* ───────────── pixel font 5x7 ───────────── */
const GLYPH = Object.fromEntries(Object.entries({
  A: '.###./#...#/#...#/#####/#...#/#...#/#...#', B: '####./#...#/#...#/####./#...#/#...#/####.', C: '.####/#..../#..../#..../#..../#..../.####',
  D: '####./#...#/#...#/#...#/#...#/#...#/####.', E: '#####/#..../#..../####./#..../#..../#####', F: '#####/#..../#..../####./#..../#..../#....',
  G: '.####/#..../#..../#..##/#...#/#...#/.###.', H: '#...#/#...#/#...#/#####/#...#/#...#/#...#', I: '#####/..#../..#../..#../..#../..#../#####',
  J: '..###/...#./...#./...#./...#./#..#./.##..', K: '#...#/#..#./#.#../##.../#.#../#..#./#...#', L: '#..../#..../#..../#..../#..../#..../#####',
  M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#', N: '#...#/##..#/#.#.#/#..##/#...#/#...#/#...#', O: '.###./#...#/#...#/#...#/#...#/#...#/.###.',
  P: '####./#...#/#...#/####./#..../#..../#....', Q: '.###./#...#/#...#/#...#/#.#.#/#..#./.##.#', R: '####./#...#/#...#/####./#.#../#..#./#...#',
  S: '.####/#..../#..../.###./....#/....#/####.', T: '#####/..#../..#../..#../..#../..#../..#..', U: '#...#/#...#/#...#/#...#/#...#/#...#/.###.',
  V: '#...#/#...#/#...#/#...#/#...#/.#.#./..#..', W: '#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#', X: '#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
  Y: '#...#/#...#/.#.#./..#../..#../..#../..#..', Z: '#####/....#/...#./..#../.#.../#..../#####',
}).map(([k, v]) => [k, v.split('/')]));

/* ───────────── photo → 40×40 grid ───────────── */
const isSkin = (R, G, B) => {
  const l = (0.299 * R + 0.587 * G + 0.114 * B) / 255;
  const cb = 128 - 0.168736 * R - 0.331264 * G + 0.5 * B;
  const cr = 128 + 0.5 * R - 0.418688 * G - 0.081312 * B;
  return cb > 77 && cb < 135 && cr > 133 && cr < 180 && l > 0.18;
};
function headMask(rgb, dilate = 2) {
  const skin = Array.from({ length: 40 }, (_, j) => Array.from({ length: 40 }, (_, i) => {
    const p = (j * 40 + i) * 3;
    return isSkin(rgb[p], rgb[p + 1], rgb[p + 2]);
  }));
  const subject = skin.map(row => row.slice());
  for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) {
    if (!skin[j][i]) continue;
    for (let dj = -dilate; dj <= dilate; dj++) for (let di = -dilate; di <= dilate; di++) {
      const y = j + dj, x = i + di;
      if (y < 0 || x < 0 || y > 39 || x > 39 || di * di + dj * dj > dilate * dilate + 1) continue;
      subject[y][x] = true;
    }
  }
  return subject;
}
function faceTone(lum) {
  let t = Math.max(0, Math.min(1, lum / 255));
  const s = t * t * (3 - 2 * t);
  t = t * 0.4 + s * 0.6;
  return Math.pow(t, 1.08) * 255;
}
async function photoGrid() {
  const avatarPath = path.join(REPO, 'profile', 'avatar.jpg');
  const meta = await sharp(avatarPath).metadata();
  const cropSize = Math.round(Math.min(meta.width * 0.52, meta.height * 0.43));
  const left = Math.max(0, Math.min(meta.width - cropSize, Math.round(meta.width * 0.72 - cropSize * 0.5)));
  const top = Math.max(0, Math.min(meta.height - cropSize, Math.round(meta.height * 0.29 - cropSize * 0.5)));
  const crop = sharp(avatarPath).extract({ left, top, width: cropSize, height: cropSize });
  const { data: raw } = await crop.clone()
    .resize(40, 40, { kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { data: rgb } = await crop.clone()
    .normalize()
    .resize(40, 40, { kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const subject = headMask(raw);
  const cells = [];
  for (let j = 0; j < 40; j++) {
    for (let i = 0; i < 40; i++) {
      const p = (j * 40 + i) * 3;
      const dist = Math.hypot(i - 19.5, j - 19.5);
      const r = dist / 20;
      const inCircle = dist < 20.2;
      let lum = 0.2126 * rgb[p] + 0.7152 * rgb[p + 1] + 0.0722 * rgb[p + 2];
      if (inCircle && subject[j][i] && r < 0.78) lum = faceTone(lum);
      const level = Math.max(0, Math.min(6, Math.floor(lum / 36.6)));
      let fade = 0;
      if (r > 0.78) {
        fade = Math.min(1, (r - 0.78) / 0.22);
        fade = fade * fade * (3 - 2 * fade);
      }
      cells.push({ level, inCircle, subject: inCircle && subject[j][i], fade });
    }
  }
  return cells;
}

/* ───────────── icons ───────────── */
const LINE = {
  java: '<path d="M9 3.2c1.6 1.5.4 2.6-.3 3.4 1.8-.6 3.3-2.1 2.4-4.2"/><path d="M12.4 2.6c1.8 1.7.5 3-.3 3.9 2-.7 3.6-2.4 2.6-4.7"/><path d="M7.4 10.2c2.8 1.1 7.6 1.1 10.2 0"/><path d="M6.6 13.1c3.3 1.3 8.8 1.3 11.6 0"/><path d="M8.1 16.2c2.4.9 6.4.9 8.6 0"/><path d="M8.8 8.2c.2 3.6.4 6.8.2 9.4"/><path d="M15.4 8.2c-.2 3.6-.4 6.8-.2 9.4"/><path d="M7.2 19.4c2.8 1.4 7.2 1.4 10 0"/>',
  testng: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M7.2 8.2h5.2M9.8 8.2v8"/><path d="M13.4 16.2V8.2l4.2 8V8.2"/>',
  'rest assured': '<path d="M8.2 5.2 4.4 12l3.8 6.8"/><path d="M15.8 5.2 19.6 12l-3.8 6.8"/><path d="M13.2 6.4 10.6 17.6"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10.5V16M8 7.6v.01M12 16v-5.5M12 13c0-1.6 1-2.6 2.5-2.6S17 11.4 17 13v3"/>',
  mysql: '<ellipse cx="12" cy="6.2" rx="7.2" ry="2.6"/><path d="M4.8 6.2v11.4c0 1.5 3.2 2.6 7.2 2.6s7.2-1.1 7.2-2.6V6.2"/><path d="M4.8 12c0 1.5 3.2 2.6 7.2 2.6s7.2-1.1 7.2-2.6"/>',
};
const SI_ALIAS = {
  java: null,
  selenium: 'siSelenium',
  testng: null,
  'rest assured': null,
  gradle: 'siGradle',
  typescript: 'siTypescript',
  react: 'siReact',
  'node.js': 'siNodedotjs',
  python: 'siPython',
  mysql: null,
  postman: 'siPostman',
  docker: 'siDocker',
  git: 'siGit',
  'github actions': 'siGithubactions',
  linux: 'siLinux',
  'intellij idea': 'siIntellijidea',
  github: 'siGithub',
  linkedin: null,
  x: 'siX',
  email: 'siGmail',
  gmail: 'siGmail',
};
function icon(c, key, x, y, size, fill) {
  const k = String(key).toLowerCase();
  const siKey = k in SI_ALIAS ? SI_ALIAS[k] : null;
  const ic = siKey && si[siKey];
  if (ic) return `<g transform="translate(${f2(x)} ${f2(y)}) scale(${f2(size / 24)})"><path d="${ic.path}" fill="${fill}"/></g>`;
  const line = LINE[k];
  if (!line) return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="6" fill="${fill}"/>`;
  return `<g transform="translate(${f2(x)} ${f2(y)}) scale(${f2(size / 24)})" fill="none" stroke="${fill}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${line}</g>`;
}

function linkIcon(link) {
  if (link.id === 'email') return 'email';
  if (link.id === 'linkedin') return 'linkedin';
  if (link.id === 'x') return 'x';
  return 'github';
}

/* ───────────── cards ───────────── */
async function header(T, photo) {
  const c = new Card(1280, 420, T, 13, `${cfg.headerName}: ${cfg.role}, ${cfg.location}`);
  c.chrome();
  const P = 9, x0 = 45, y0 = 30;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    const cell = photo[y * 40 + x];
    if (cell.subject) {
      const fill = cell.fade ? mix(PORTRAIT[T.id][cell.level], T.sh[0], cell.fade) : PORTRAIT[T.id][cell.level];
      c.rect(x0 + x * P, y0 + y * P, 7.4, 7.4, { rx: 1.8, fill, cls: c.anim('pop', 0.1 + ((x + y) / 78) * 1.7) });
    } else {
      c.rect(x0 + x * P, y0 + y * P, 7.4, 7.4, { rx: 1.8, fill: T.sh[0], style: 'opacity:.32' });
    }
  }

  const name = cfg.headerName.toUpperCase().replace(/[^A-Z]/g, ''), cols = name.length * 6 - 1;
  const GC = cols + 2, GR = 9, pitch = 21, sz = 17, gx = 455, gy = 62;
  const lit = new Set();
  [...name].forEach((ch, i) => GLYPH[ch].forEach((row, r) => [...row].forEach((v, k) => { if (v === '#') lit.add(`${1 + i * 6 + k},${1 + r}`); })));
  const R = rng(7), HF = 'opacity:0;transform:scale(.2);fill:var(--r)', RS = 'opacity:1;transform:scale(1);fill:var(--r)', ON = 'opacity:1;transform:scale(1);fill:var(--on)';
  const clip = [];
  for (let r = 0; r < GR; r++) for (let k = 0; k < GC; k++) {
    const x = gx + k * pitch, y = gy + r * pitch, rv = R(), rl = rv < 0.6 ? 0 : rv < 0.9 ? 1 : 2, rc = T.sh[rl];
    const dp = 0.2 + k * 0.03 + r * 0.01;
    if (lit.has(`${k},${r}`)) {
      const dl = 2.0 + k * 0.055, ca = 9.6 + k * 0.01;
      const cls = c.K([[0, HF], [dp, HF], [dp + 0.45, RS], [dl, RS], [dl + 0.35, ON], [ca, ON], [ca + 0.5, HF]]);
      c.rect(x, y, sz, sz, { rx: 3.5, fill: T.sh[4], cls, style: `--r:${rc}` });
      clip.push(`<rect x="${x}" y="${y}" width="${sz}" height="${sz}" rx="3.5"/>`);
    } else c.rect(x, y, sz, sz, { rx: 3.5, fill: rc, cls: c.anim('pop', dp) });
  }
  const off = 'opacity:0;transform:translateX(-140px)';
  const sweep = c.K([[0, off], [5.0, 'opacity:1;transform:translateX(-140px)'], [7.0, 'opacity:1;transform:translateX(800px)'], [7.05, 'opacity:0;transform:translateX(800px)'], [7.1, off]]);
  c.raw(`<defs><clipPath id="nm">${clip.join('')}</clipPath><linearGradient id="sw" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`);
  c.raw(`<g clip-path="url(#nm)"><rect class="${sweep}" x="${gx}" y="${gy}" width="140" height="${GR * pitch}" fill="url(#sw)" style="opacity:0"/></g>`);

  const ty = gy + GR * pitch + 48;
  c.text(gx, ty, cfg.role, { size: 20, bold: true, cls: c.anim('fade', 1.4) });
  c.text(gx, ty + 32, `// ${cfg.location}`, { size: 19, fill: T.sub, cls: c.anim('fade', 1.8) });
  c.text(gx, ty + 60, `github.com/${cfg.username}`, { size: 16, fill: T.acc, cls: c.anim('fade', 2.2) });
  return c.finish();
}

async function about(T) {
  const items = cfg.about, h = 120 + items.length * 56;
  const c = new Card(1280, h, T, 12, 'About: git log of recent work'); c.chrome();
  c.title('git log --graph --oneline --decorate');
  const x = 64, y0 = 108, pitch = 56, yl = y0 + (items.length - 1) * pitch;
  const L = yl - y0;
  const draw = c.K([[0, `stroke-dashoffset:${L}`], [0.5, `stroke-dashoffset:${L}`], [0.5 + items.length * 0.7, 'stroke-dashoffset:0'], [9.3, 'stroke-dashoffset:0'], [9.8, `stroke-dashoffset:${L}`]]);
  c.raw(`<path class="${draw}" d="M${x} ${y0}V${yl}" stroke="${T.sh[2]}" stroke-width="3" stroke-linecap="round" fill="none" stroke-dasharray="${L}" style="transform-box:view-box"/>`);
  items.forEach((it, i) => {
    const y = y0 + i * pitch, d = 0.5 + i * 0.7;
    c.rect(x - 8, y - 8, 16, 16, { rx: 4, fill: i === 0 ? T.sh[4] : T.sh[3], cls: c.anim('pop', d) });
    c.text(104, y + 7, shortHash(it.message), { size: 22, fill: T.acc, cls: c.anim('slide', d) });
    if (i === 0) c.text(214, y + 7, '(HEAD -> main)', { size: 22, bold: true, fill: T.sh[2], cls: c.anim('slide', d) });
    c.text(i === 0 ? 440 : 214, y + 7, it.message, { size: 20, cls: c.anim('slide', d + 0.1) });
    c.text(1232, y + 6, it.date, { size: 17, fill: T.sub, anchor: 'end', cls: c.anim('slide', d + 0.15) });
  });
  return c.finish();
}

async function stack(T) {
  const items = cfg.stack, per = 8, rows = Math.ceil(items.length / per), tile = 127, gap = 24, x0 = 48, y0 = 84;
  const h = y0 + rows * (tile + gap) + 12;
  const c = new Card(1280, h, T, 12, `Stack: ${items.join(', ')}`); c.chrome(); c.title('ls -1 stack/');
  items.forEach((nm, i) => {
    const r = Math.floor(i / per), k = i % per, x = x0 + k * (tile + gap), y = y0 + r * (tile + gap), d = 0.3 + i * 0.16;
    for (const ch of nm) c.chars.add(ch);
    c.raw(`<g transform="translate(${x} ${y})"><g class="${c.anim('flip', d)}"><rect width="${tile}" height="${tile}" rx="14" fill="${T.tile}" stroke="${T.border}" stroke-width="2"/>${icon(c, nm, tile / 2 - 24, 24, 48, T.acc)}<text x="${tile / 2}" y="${tile - 20}" font-size="13" font-weight="700" text-anchor="middle" fill="${T.text}">${E(nm)}</text></g></g>`);
  });
  return c.finish();
}

async function stats(T) {
  const s = DATA.stats, c = new Card(630, 370, T, 12, `Stats: ${s.commits} commits, ${s.prs} pull requests, ${s.issues} issues, ${s.stars} stars, ${s.repos} repos`);
  c.chrome(); c.title('git shortlog'); c.sampleTag(SAMPLE);
  const cols = [['commits', s.commits], ['PRs', s.prs], ['issues', s.issues], ['stars', s.stars], ['repos', s.repos]];
  const base = 318, bw = 60, bh = 14, bg = 4, cx0 = 48 + bw / 2;
  cols.forEach(([label, v], j) => {
    const n = v > 0 ? Math.min(12, Math.max(1, Math.ceil(Math.log2(v + 1)))) : 0, cx = cx0 + j * ((630 - 96 - bw) / 4), t0 = 0.3 + j * 0.25;
    for (let i = 0; i < n; i++) {
      const y = base - (i + 1) * (bh + bg) + bg;
      c.rect(cx - bw / 2, y, bw, bh, { rx: 3, fill: T.sh7[2 + Math.round((i / Math.max(1, n - 1)) * 4)], cls: c.anim('drop', t0 + i * 0.07) });
    }
    c.text(cx, base - n * (bh + bg) - 8, num(v), { size: 20, bold: true, anchor: 'middle', cls: c.anim('fade', t0 + n * 0.07 + 0.15) });
    c.text(cx, base + 28, label, { size: 15, fill: T.sub, anchor: 'middle', cls: c.anim('fade', t0) });
  });
  return c.finish();
}

async function languages(T) {
  const raw = [...DATA.languages].sort((a, b) => (a.name === 'Other') - (b.name === 'Other') || b.size - a.size);
  const named = raw.filter(l => l.name !== 'Other'), top = named.slice(0, 5);
  const rest = raw.slice(top.length).reduce((a, l) => a + l.size, 0);
  const packed = rest > 0 ? [...top, { name: 'Other', size: rest }] : top, tot = packed.reduce((a, l) => a + l.size, 0) || 1;
  const exact = packed.map(l => (l.size / tot) * 100), rawCnt = exact.map(Math.floor);
  let left = 100 - rawCnt.reduce((a, b) => a + b, 0);
  exact.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => rawCnt[i]++);
  const arr = packed.filter((_, i) => rawCnt[i] > 0), cnt = rawCnt.filter(n => n > 0);
  const c = new Card(630, 370, T, 12, `Languages: ${arr.map((l, i) => `${l.name} ${cnt[i]}%`).join(', ')}`);
  c.chrome(); c.title('linguist --breakdown'); c.sampleTag(SAMPLE);
  const gx = 48, gy = 84, pitch = 27, sz = 22, colors = arr.map((l, i) => (l.name === 'Other' ? T.sh7[1] : T.sh7[6 - i]));
  let idx = 0;
  arr.forEach((l, li) => { for (let k = 0; k < cnt[li]; k++, idx++) c.rect(gx + (idx % 10) * pitch, gy + Math.floor(idx / 10) * pitch, sz, sz, { rx: 4, fill: colors[li], cls: c.anim('pop', 0.3 + idx * 0.03) }); });
  arr.forEach((l, i) => {
    const y = 110 + i * 40, d = 0.6 + i * 0.35;
    c.rect(348, y - 14, 18, 18, { rx: 4, fill: colors[i], cls: c.anim('pop', d) });
    c.text(378, y, l.name, { size: 18, bold: true, cls: c.anim('fade', d) });
    c.text(582, y, `${cnt[i]}%`, { size: 18, fill: T.sub, anchor: 'end', cls: c.anim('fade', d) });
  });
  return c.finish();
}

async function streak(T) {
  const weeks = DATA.calendar.weeks, days = weeks.flat(), S = streaks(days);
  const c = new Card(1280, 330, T, 12, `Streak: ${num(DATA.calendar.total)} contributions, current streak ${S.current.len} days, longest streak ${S.best.len} days`);
  c.chrome(); c.title('git log --since="1 year ago" --stat'); c.sampleTag(SAMPLE);
  const x0 = 72, y0 = 104, pitch = 17, sz = 14, max = Math.max(1, ...days.map(d => d.count));
  const lvl = n => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  const pos = new Map(); let lastLab = -9;
  weeks.forEach((w, wi) => {
    w.forEach(d => {
      const r = new Date(d.date + 'T00:00:00Z').getUTCDay(), x = x0 + wi * pitch, y = y0 + r * pitch; pos.set(d.date, [x, y]);
      c.rect(x, y, sz, sz, { rx: 3, fill: T.sh[lvl(d.count)], cls: c.anim('pop', 0.15 + wi * 0.03 + r * 0.01) });
    });
    const m = new Date(w[0].date + 'T00:00:00Z').getUTCMonth(), pm = wi ? new Date(weeks[wi - 1][0].date + 'T00:00:00Z').getUTCMonth() : -1;
    if (m !== pm && wi - lastLab >= 3 && wi < 51) { c.text(x0 + wi * pitch, y0 - 12, MON[m], { size: 13, fill: T.sub, cls: c.anim('fade', 0.3) }); lastLab = wi; }
  });
  ['Mon', 'Wed', 'Fri'].forEach((s, i) => c.text(x0 - 12, y0 + (1 + i * 2) * pitch + 11, s, { size: 12, fill: T.sub, anchor: 'end' }));
  const run = days.slice(S.best.s, S.best.e + 1), step = Math.min(0.09, 4.2 / Math.max(1, run.length));
  run.forEach((d, i) => { const [x, y] = pos.get(d.date); c.rect(x - 1, y - 1, sz + 2, sz + 2, { rx: 3.5, fill: T.sh[4], stroke: T.text, sw: 1.5, cls: c.K([[0, 'opacity:0'], [2.6 + i * step, 'opacity:0'], [2.75 + i * step, 'opacity:1'], [9.2, 'opacity:1'], [9.7, 'opacity:0']]) }); });
  const ly = y0 + 7 * pitch + 22; c.text(x0, ly + 11, 'Less', { size: 13, fill: T.sub });
  T.sh.forEach((col, i) => c.rect(x0 + 44 + i * 19, ly, 14, 14, { rx: 3, fill: col }));
  c.text(x0 + 44 + 5 * 19 + 6, ly + 11, 'More', { size: 13, fill: T.sub });
  const rangeTxt = S.best.len ? `${fmtD(days[S.best.s].date)} – ${fmtD(days[S.best.e].date)}` : '';
  c.text(x0, ly + 52, `longest streak: ${S.best.len} days  ${rangeTxt}`, { size: 16, fill: T.sub, cls: c.anim('fade', 2.6) });
  const px = 1010;
  const curTxt = S.current.len ? `${fmtD(days[S.current.s].date)} – ${fmtD(days[S.current.e].date)}` : 'no active streak';
  [[num(DATA.calendar.total), 'contributions', `${fmtD(days[0].date)} – ${fmtD(days[days.length - 1].date)}`], [`${S.current.len}`, 'current streak (days)', curTxt], [`${S.best.len}`, 'longest streak (days)', rangeTxt]]
    .forEach(([big, lab, sub], i) => {
      const y = 108 + i * 72, d = 0.6 + i * 0.5;
      c.text(px, y + 22, big, { size: 38, bold: true, fill: i === 2 ? T.acc : T.text, cls: c.anim('fade', d) });
      c.text(px, y + 42, lab, { size: 14, fill: T.text, cls: c.anim('fade', d) });
      c.text(px, y + 59, sub, { size: 12, fill: T.sub, cls: c.anim('fade', d) });
    });
  return c.finish();
}

async function projectsHead(T) {
  const c = new Card(1280, 96, T, 12, 'Projects'); c.chrome();
  c.text(48, 58, '$', { size: 24, bold: true, fill: T.acc, cls: c.anim('fade', 0.05) });
  c.text(80, 58, 'ls -1 ~/projects', { size: 24, bold: true, cls: c.anim('fade', 0.05) });
  for (let i = 0; i < 12; i++) c.rect(1232 - (12 - i) * 22, 38, 16, 16, { rx: 4, fill: T.sh7[1 + (i % 6)], cls: c.anim('pop', 0.3 + i * 0.06) });
  return c.finish();
}
async function project(T, p, idx) {
  const c = new Card(630, 200, T, 12, `${p.name}: ${p.description}`); c.chrome();
  const d0 = 0.2 + idx * 0.25;
  c.rect(48, 36, 22, 22, { rx: 5, fill: T.sh[3], cls: c.anim('pop', d0) });
  c.text(84, 54, p.name, { size: 26, bold: true, fill: T.text, cls: c.anim('fade', d0) });
  wrap(p.description, 58).slice(0, 3).forEach((l, i) => c.text(48, 86 + i * 20, l, { size: 15, fill: T.sub, cls: c.anim('fade', d0 + 0.2) }));
  c.rect(48, 156, 14, 14, { rx: 3, fill: T.acc, cls: c.anim('pop', d0 + 0.4) });
  c.text(72, 168, p.language, { size: 15, bold: true, cls: c.anim('fade', d0 + 0.4) });
  let x = 72 + p.language.length * 9 + 28;
  p.tags.forEach((t, i) => { const w = t.length * 8.4 + 22; c.rect(x, 152, w, 26, { rx: 6, fill: T.tile, stroke: T.border, sw: 1.5, cls: c.anim('pop', d0 + 0.55 + i * 0.12) }); c.text(x + w / 2, 170, t, { size: 14, fill: T.text, anchor: 'middle', cls: c.anim('fade', d0 + 0.6 + i * 0.12) }); x += w + 10; });
  return c.finish();
}
async function link(T, l, idx) {
  const c = new Card(300, 96, T, 12, l.label); c.chrome();
  const d = 0.2 + idx * 0.2;
  c.raw(`<g class="${c.anim('pop', d)}">${icon(c, linkIcon(l), 40, 28, 40, T.acc)}</g>`);
  c.text(100, 56, l.label, { size: 24, bold: true, cls: c.anim('fade', d + 0.15) });
  return c.finish();
}
async function footer(T) {
  const c = new Card(1280, 190, T, 10, 'git push origin main: Everything up-to-date'); c.chrome();
  c.text(48, 56, '$', { size: 24, bold: true, fill: T.acc, cls: c.anim('fade', 0.05) });
  c.text(80, 56, 'git push origin main', { size: 24, bold: true, cls: c.anim('fade', 0.05) });
  const n = 48, pitch = 24;
  for (let i = 0; i < n; i++) c.rect(48 + i * pitch, 86, 18, 18, { rx: 4, fill: T.sh7[2 + Math.floor((i / n) * 5)], cls: c.anim('pop', 0.8 + i * 0.05) });
  c.rect(48, 136, 14, 14, { rx: 3, fill: T.acc, cls: c.anim('pop', 3.6) });
  c.text(76, 149, 'Everything up-to-date', { size: 20, bold: true, cls: c.anim('fade', 3.6) });
  return c.finish();
}

/* ───────────── build ───────────── */
fs.mkdirSync(CARDS, { recursive: true });
const photo = await photoGrid();
const written = new Set();
const write = async (name, fn) => {
  for (const T of Object.values(THEMES)) {
    const file = `${name}-${T.id}.svg`;
    fs.writeFileSync(path.join(CARDS, file), await fn(T));
    written.add(file);
  }
};
await write('header', T => header(T, photo));
await write('about', about); await write('stack', stack); await write('stats', stats);
await write('languages', languages); await write('streak', streak); await write('projects', projectsHead);
for (const [i, p] of cfg.projects.entries()) await write(`project-${i}`, T => project(T, p, i));
for (const [i, l] of cfg.links.entries()) await write(`link-${i}`, T => link(T, l, i));
await write('footer', footer);
for (const file of fs.readdirSync(CARDS)) if (file.endsWith('.svg') && !written.has(file)) fs.unlinkSync(path.join(CARDS, file));

const pic = (n, alt, w) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${n}-dark.svg"><img src="profile/cards/${n}-light.svg" alt="${E(alt)}" width="${w}"></picture>`;
const lnk = (u, inner) => `<a href="${E(u)}">${inner}</a>`;
const readme = `<div align="center">

${pic('header', `${cfg.headerName}: ${cfg.role}, ${cfg.location}`, '100%')}

${pic('about', 'About me, written as a git log', '100%')}

${pic('stack', 'Tech stack: ' + cfg.stack.join(', '), '100%')}

${pic('stats', 'GitHub stats: commits, pull requests, issues, stars and repositories', '49%')}
${pic('languages', 'Language breakdown as 100 squares', '49%')}

${pic('streak', 'Contribution calendar for the last year with the longest streak highlighted', '100%')}

${pic('projects', 'Projects', '100%')}

${cfg.projects.map((p, i) => lnk(p.url, pic(`project-${i}`, `${p.name}: ${p.description}`, '49%'))).join('\n')}

${cfg.links.map((l, i) => lnk(l.url, pic(`link-${i}`, l.label, '23%'))).join('\n')}

${pic('footer', 'git push origin main: Everything up-to-date', '100%')}

</div>
`;
fs.writeFileSync(path.join(REPO, 'README.md'), readme);
console.log(`Rendered ${written.size} cards (${SAMPLE ? 'sample' : 'real'} data).`);
