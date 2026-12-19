// Draws every card in light and dark into profile/cards/ and writes README.md.
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadData, languagePercents, streaks } from './lib/data.mjs';
import { iconMarkup } from './lib/icons.mjs';
import { loadPortrait, toShades, GRID } from './lib/photo.mjs';
import { nameCells } from './lib/pixel.mjs';
import {
  Card, contentHash, esc, fmtDay, fmtNum, makeTheme, shortHash, wrap,
} from './lib/svg.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(await readFile(join(root, 'profile', 'config.json'), 'utf8'));
const data = await loadData(root);
const portrait = await loadPortrait(root, cfg.photo);
const FULL = 1280;
const HALF = 630;
const sampleNote = data.sample ? ' Sample data.' : '';

const LANG_COLORS = {
  HTML: '#E34C26', CSS: '#663399', JavaScript: '#F1E05A', Java: '#B07219',
  Python: '#3572A5', TypeScript: '#3178C6', Gherkin: '#5B2063', Shell: '#89E051',
};

function langColor(name) {
  return data.languages.find((l) => l.name === name)?.color || LANG_COLORS[name] || '#E1141A';
}

function sampleBadge(card, x, y) {
  if (!data.sample) return;
  card.add(`<rect x="${x}" y="${y}" width="118" height="24" rx="6" fill="${card.theme.accent}"/>`);
  card.add(card.text(x + 59, y + 17, 'Sample data', { size: 12, fill: '#FBF3EC', anchor: 'middle', weight: 700 }));
}

function square(card, x, y, s, fill, delay, extra = '') {
  const r = Math.max(1.2, s * 0.18);
  return `<rect class="sq rise ${card.ripple(delay)}" x="${x}" y="${y}" width="${s}" height="${s}" rx="${r}" fill="${fill}" ${extra}/>`;
}

function header(theme) {
  const W = FULL;
  const H = 420;
  const card = new Card({
    w: W, h: H, theme, cycle: 14,
    title: `${cfg.headerName}: ${cfg.role}. ${cfg.location}.`,
  });
  card.frame();

  const shades = toShades(portrait.lum, theme.mode);
  const cell = 8.1;
  const px0 = 42;
  const py0 = 48;
  for (let r = 0; r < GRID; r++) {
    for (let q = 0; q < GRID; q++) {
      const lv = shades[r * GRID + q];
      const x = px0 + q * cell;
      const y = py0 + r * cell;
      const fill = lv < 0 ? theme.empty : theme.shades[lv];
      const delay = 0.15 * (q / GRID) + 0.85 * (r / GRID);
      card.add(square(card, x, y, cell - 1.35, fill, delay * 0.55));
    }
  }

  const name = nameCells(cfg.headerName);
  const nCell = 16.4;
  const nx0 = 448;
  const ny0 = 58;
  const cols = 46;
  const rows = 11;
  const days = data.calendar?.days || [];
  const nameSet = new Set(name.cells.map((bit) => `${bit.x},${bit.y}`));
  const gx = nx0 + 28;
  const gy = ny0 + 28;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const day = days[(y * cols + x) % Math.max(1, days.length)];
      const count = day?.count || 0;
      // Keep the contribution field quiet so the finished name stays crisp.
      const level = count === 0 ? 0 : count < 5 ? 1 : 2;
      const fill = theme.filled[level];
      card.add(square(card, nx0 + x * (nCell - 1.2), ny0 + y * (nCell - 1.2), nCell - 3.4, fill, (x / cols) * 0.28));
    }
  }

  const lit = theme.mode === 'dark' ? theme.shades[6] : theme.shades[5];
  const glow = theme.mode === 'dark' ? '#FFD0D1' : '#FFF6F4';
  card.css(`
    @keyframes nameLit {
      0%, 8% { opacity: 0; }
      16%, 80% { opacity: 1; }
      90%, 100% { opacity: 0; }
    }
    @keyframes sweep {
      0%, 18% { opacity: 0; transform: translateX(0); }
      28% { opacity: .85; }
      48% { opacity: .85; transform: translateX(${name.cols * nCell}px); }
      58%, 100% { opacity: 0; transform: translateX(${name.cols * nCell}px); }
    }
    .namebit { animation: nameLit ${card.cycle}s ease-in-out infinite; }
    .sweep { animation: sweep ${card.cycle}s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) {
      .namebit, .sweep { animation: none !important; opacity: 1 !important; transform: none !important; }
      .sweep { opacity: 0 !important; }
    }
  `);

  for (const bit of name.cells) {
    const x = gx + bit.x * nCell;
    const y = gy + bit.y * nCell;
    const delay = bit.letter / Math.max(1, cfg.headerName.length - 1);
    card.add(`<rect class="sq namebit" x="${x}" y="${y}" width="${nCell - 2.4}" height="${nCell - 2.4}" rx="2.4" fill="${lit}" style="animation-delay:${(delay * 0.7).toFixed(2)}s"/>`);
  }
  card.add(`<rect class="sweep" x="${gx}" y="${gy - 4}" width="22" height="${7 * nCell + 8}" rx="6" fill="${glow}" opacity="0"/>`);

  card.add(card.text(448, 292, cfg.role, { size: 20, fill: theme.text, weight: 600 }));
  card.add(card.text(448, 328, cfg.location, { size: 18, fill: theme.muted, weight: 500 }));
  card.add(card.text(448, 368, `@${cfg.username}`, { size: 16, fill: theme.accent, weight: 600 }));
  void nameSet;
  return card;
}

function about(theme) {
  const W = FULL;
  const H = 318;
  const card = new Card({
    w: W, h: H, theme, cycle: 12,
    title: `About: ${cfg.about.map((a) => `${a.message}, ${a.date}`).join('; ')}`,
  });
  card.frame();
  card.add(card.text(36, 42, 'git log --graph --decorate', { size: 16, fill: theme.muted, weight: 600 }));

  const lineH = 58;
  const top = 78;
  card.css(`
    @keyframes drawBranch { 0%, 6% { stroke-dashoffset: 240; } 28%, 80% { stroke-dashoffset: 0; } 92%, 100% { stroke-dashoffset: 240; } }
    .branch { stroke-dasharray: 240; animation: drawBranch ${card.cycle}s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) { .branch { animation: none !important; stroke-dashoffset: 0 !important; } }
  `);
  card.add(`<path class="branch" d="M52 ${top + 8} V ${top + (cfg.about.length - 1) * lineH + 8}" fill="none" stroke="${theme.accent}" stroke-width="3"/>`);

  cfg.about.forEach((entry, i) => {
    const y = top + i * lineH;
    const hash = shortHash(`${entry.message}|${entry.date}`);
    const head = entry.head ? ' (HEAD -> main)' : '';
    const delay = i / cfg.about.length;
    card.add(square(card, 44, y, 16, theme.accent, delay * 0.4));
    card.add(card.text(78, y + 14, `* ${hash}${head}`, { size: 16, fill: theme.accent, weight: 700, cls: `rise ${card.ripple(delay * 0.35)}` }));
    card.add(card.text(78, y + 38, entry.message, { size: 18, fill: theme.text, weight: 500, cls: `rise ${card.ripple(delay * 0.35 + 0.08)}` }));
    card.add(card.text(1244, y + 38, entry.date, { size: 16, fill: theme.muted, anchor: 'end', cls: `rise ${card.ripple(delay * 0.35 + 0.1)}` }));
  });
  return card;
}

function stack(theme) {
  const W = FULL;
  const H = 292;
  const card = new Card({
    w: W, h: H, theme, cycle: 12,
    title: `Stack: ${cfg.stack.join(', ')}`,
  });
  card.frame();
  card.add(card.text(36, 40, 'Stack', { size: 18, fill: theme.text, weight: 700 }));

  const tile = 132;
  const gap = 14;
  const originX = 36;
  const originY = 62;
  card.css(`
    @keyframes flipIn {
      0%, 4% { opacity: 0; transform: perspective(400px) rotateY(80deg) scale(.86); }
      16%, 80% { opacity: 1; transform: none; }
      90%, 100% { opacity: 0; transform: perspective(400px) rotateY(-70deg) scale(.9); }
    }
    .tile { transform-box: fill-box; transform-origin: center; animation: flipIn ${card.cycle}s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) { .tile { animation: none !important; opacity: 1 !important; transform: none !important; } }
  `);

  cfg.stack.forEach((name, i) => {
    const col = i % 8;
    const row = Math.floor(i / 8);
    const x = originX + col * (tile + gap);
    const y = originY + row * (tile - 18);
    const delay = (i / cfg.stack.length) * 1.4;
    card.add(`<g class="tile" style="animation-delay:${delay.toFixed(2)}s">`);
    card.add(`<rect x="${x}" y="${y}" width="${tile}" height="${tile - 28}" rx="16" fill="${theme.mode === 'dark' ? '#1C0E10' : '#FFF8F4'}" stroke="${theme.border}"/>`);
    card.add(iconMarkup(name, { x: x + 46, y: y + 16, size: 40, fill: theme.accent }));
    card.add(card.text(x + tile / 2, y + 86, name, { size: 13, fill: theme.text, anchor: 'middle', weight: 600 }));
    card.add('</g>');
  });
  return card;
}

function stats(theme) {
  const W = HALF;
  const H = 340;
  const card = new Card({
    w: W, h: H, theme, cycle: 12,
    title: `GitHub stats${sampleNote}: ${fmtNum(data.totals.commits)} commits, ${fmtNum(data.totals.pullRequests)} pull requests, ${fmtNum(data.totals.issues)} issues, ${fmtNum(data.totals.stars)} stars, ${fmtNum(data.totals.repos)} repos.`,
  });
  card.frame();
  card.add(card.text(28, 40, 'Stats', { size: 18, fill: theme.text, weight: 700 }));
  sampleBadge(card, 484, 20);

  const items = [
    ['Commits', data.totals.commits],
    ['PRs', data.totals.pullRequests],
    ['Issues', data.totals.issues],
    ['Stars', data.totals.stars],
    ['Repos', data.totals.repos],
  ];
  const max = Math.max(1, ...items.map(([, n]) => n));
  const baseY = 292;
  const block = 16;
  items.forEach(([label, value], i) => {
    const x = 36 + i * 118;
    const blocks = value <= 0 ? 0 : Math.max(1, Math.round((Math.log(value + 1) / Math.log(max + 1)) * 9));
    card.add(card.text(x + 40, 78, fmtNum(value), { size: 22, fill: theme.text, anchor: 'middle', weight: 700 }));
    if (blocks === 0) {
      card.add(`<rect x="${x + 32}" y="${baseY - 20}" width="${block}" height="${block}" rx="3" fill="${theme.empty}" stroke="${theme.border}"/>`);
    }
    for (let b = 0; b < blocks; b++) {
      const y = baseY - (b + 1) * (block + 4);
      const fill = theme.shades[Math.min(6, 2 + b)];
      card.add(square(card, x + 32, y, block, fill, 0.15 + b * 0.05 + i * 0.04));
    }
    card.add(card.text(x + 40, 322, label, { size: 13, fill: theme.muted, anchor: 'middle', weight: 600 }));
  });
  return card;
}

function languages(theme) {
  const W = HALF;
  const H = 340;
  const langs = languagePercents(data.languages);
  const card = new Card({
    w: W, h: H, theme, cycle: 12,
    title: `Languages${sampleNote}: ${langs.map((l) => `${l.name} ${l.pct}%`).join(', ')}`,
  });
  card.frame();
  card.add(card.text(28, 40, 'Languages', { size: 18, fill: theme.text, weight: 700 }));
  sampleBadge(card, 484, 20);

  const cells = [];
  langs.forEach((lang, idx) => {
    for (let i = 0; i < lang.pct; i++) cells.push({ lang, idx });
  });
  while (cells.length < 100) cells.push(null);

  const size = 16;
  const gap = 4;
  const ox = 28;
  const oy = 64;
  cells.forEach((cell, i) => {
    const x = ox + (i % 10) * (size + gap);
    const y = oy + Math.floor(i / 10) * (size + gap);
    const fill = cell ? (cell.lang.color || theme.shades[2 + (cell.idx % 4)]) : theme.empty;
    card.add(square(card, x, y, size, fill, (i / 100) * 0.7));
  });

  langs.forEach((lang, i) => {
    const y = 78 + i * 36;
    const fill = lang.color || theme.shades[2 + (i % 4)];
    card.add(`<rect x="268" y="${y - 12}" width="14" height="14" rx="3" fill="${fill}"/>`);
    card.add(card.text(292, y, `${lang.name}`, { size: 14, fill: theme.text, weight: 600 }));
    card.add(card.text(600, y, `${lang.pct}%`, { size: 14, fill: theme.muted, anchor: 'end', weight: 600 }));
  });
  return card;
}

function streak(theme) {
  const W = FULL;
  const H = 312;
  const days = data.calendar.days;
  const { current, longest } = streaks(days);
  const card = new Card({
    w: W, h: H, theme, cycle: 13,
    title: `Contribution streak${sampleNote}: ${fmtNum(data.calendar.totalContributions)} contributions, current streak ${current.length} days, longest streak ${longest.length} days.`,
  });
  card.frame();
  card.add(card.text(28, 38, 'Streak', { size: 18, fill: theme.text, weight: 700 }));
  sampleBadge(card, 1134, 18);

  const weeks = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const cell = 12.4;
  const ox = 28;
  const oy = 70;
  const longestSet = new Set(longest.map((d) => d.date));
  weeks.forEach((week, wx) => {
    week.forEach((day, dy) => {
      const count = day.count;
      const level = count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : count < 10 ? 3 : 4;
      const fill = longestSet.has(day.date) ? theme.shades[theme.mode === 'dark' ? 6 : 5] : theme.filled[level];
      const delay = longestSet.has(day.date)
        ? 0.2 + (longest.findIndex((d) => d.date === day.date) / Math.max(1, longest.length)) * 0.45
        : (wx / weeks.length) * 0.25;
      card.add(square(card, ox + wx * cell, oy + dy * cell, cell - 2, fill, delay));
    });
  });

  const statsX = 760;
  const range = (list) => {
    if (!list.length) return '';
    if (list.length === 1) return fmtDay(list[0].date);
    return `${fmtDay(list[0].date)} – ${fmtDay(list[list.length - 1].date)}`;
  };
  const rows = [
    ['Total contributions', fmtNum(data.calendar.totalContributions), 'Last 12 months'],
    ['Current streak', `${current.length} day${current.length === 1 ? '' : 's'}`, current.length ? range(current) : 'No active streak'],
    ['Longest streak', `${longest.length} day${longest.length === 1 ? '' : 's'}`, range(longest)],
  ];
  rows.forEach((row, i) => {
    const y = 86 + i * 70;
    card.add(card.text(statsX, y, row[0], { size: 14, fill: theme.muted, weight: 600 }));
    card.add(card.text(statsX, y + 26, row[1], { size: 22, fill: theme.text, weight: 700 }));
    if (row[2]) card.add(card.text(statsX, y + 48, row[2], { size: 13, fill: theme.muted }));
  });
  return card;
}

function projectsHeading(theme) {
  const card = new Card({
    w: FULL, h: 92, theme, cycle: 11,
    title: 'Projects',
  });
  card.frame();
  card.add(card.text(36, 56, 'Projects', { size: 26, fill: theme.text, weight: 700 }));
  card.add(card.text(1244, 56, '4 public repositories', { size: 16, fill: theme.muted, anchor: 'end' }));
  for (let i = 0; i < 18; i++) {
    card.add(square(card, 220 + i * 16, 38, 10, theme.shades[1 + (i % 5)], i / 18 * 0.3));
  }
  return card;
}

function project(theme, item, index) {
  const W = HALF;
  const H = 228;
  const card = new Card({
    w: W, h: H, theme, cycle: 12,
    title: `${item.name}: ${item.description}`,
  });
  card.frame();
  card.add(card.text(28, 46, item.name, { size: 22, fill: theme.text, weight: 700 }));
  const lines = wrap(item.description, 52).slice(0, 3);
  lines.forEach((line, i) => {
    card.add(card.text(28, 84 + i * 24, line, { size: 15, fill: theme.muted }));
  });
  const color = langColor(item.language);
  card.add(`<circle cx="36" cy="186" r="6" fill="${color}"/>`);
  card.add(card.text(50, 191, item.language, { size: 14, fill: theme.text, weight: 600 }));
  item.tags.forEach((tag, i) => {
    const x = 176 + i * 140;
    card.add(`<rect class="rise ${card.ripple(0.2 + i * 0.08)}" x="${x}" y="170" width="128" height="30" rx="8" fill="${theme.mode === 'dark' ? '#1C0E10' : '#FFF8F4'}" stroke="${theme.border}"/>`);
    card.add(card.text(x + 64, 190, tag, { size: 13, fill: theme.text, anchor: 'middle', weight: 600 }));
  });
  return card;
}

function link(theme, item) {
  const W = 300;
  const H = 92;
  const card = new Card({
    w: W, h: H, theme, cycle: 11,
    title: `${item.label} link`,
  });
  card.frame();
  const iconName = item.id === 'email' ? 'email' : item.id === 'linkedin' ? 'LinkedIn' : item.id === 'x' ? 'X' : 'GitHub';
  card.add(iconMarkup(iconName, { x: 22, y: 26, size: 40, fill: theme.accent }));
  card.add(card.text(78, 54, item.label, { size: 22, fill: theme.text, weight: 700 }));
  for (let i = 0; i < 6; i++) {
    card.add(square(card, 230 + (i % 3) * 16, 28 + Math.floor(i / 3) * 16, 10, theme.shades[2 + (i % 4)], i * 0.05));
  }
  return card;
}

function footer(theme) {
  const W = FULL;
  const H = 128;
  const card = new Card({
    w: W, h: H, theme, cycle: 12,
    title: 'git push origin main. Everything up-to-date.',
  });
  card.frame();
  card.add(card.text(36, 48, 'git push origin main', { size: 20, fill: theme.text, weight: 700 }));
  card.css(`
    @keyframes fillbar {
      0%, 8% { width: 0; }
      42%, 80% { width: 760px; }
      92%, 100% { width: 0; }
    }
    @keyframes done {
      0%, 40% { opacity: 0; }
      50%, 80% { opacity: 1; }
      92%, 100% { opacity: 0; }
    }
    .barfill { animation: fillbar ${card.cycle}s ease-in-out infinite; }
    .done { animation: done ${card.cycle}s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) {
      .barfill { animation: none !important; width: 760px !important; }
      .done { animation: none !important; opacity: 1 !important; }
    }
  `);
  for (let i = 0; i < 38; i++) {
    card.add(`<rect x="${36 + i * 20}" y="70" width="14" height="14" rx="3" fill="${theme.empty}"/>`);
  }
  card.add(`<clipPath id="barclip"><rect class="barfill" x="36" y="70" width="760" height="14"/></clipPath>`);
  card.add(`<g clip-path="url(#barclip)">`);
  for (let i = 0; i < 38; i++) {
    card.add(`<rect x="${36 + i * 20}" y="70" width="14" height="14" rx="3" fill="${theme.shades[3 + (i % 3)]}"/>`);
  }
  card.add('</g>');
  card.add(card.text(820, 83, 'Everything up-to-date', { size: 18, fill: theme.accent, weight: 700, cls: 'done' }));
  return card;
}

const builders = [
  { file: 'header', build: header, alt: `${cfg.fullName}, ${cfg.role}, ${cfg.location}. Square portrait and contribution-built name.`, width: '100%' },
  { file: 'about', build: about, alt: `About, as a git log: ${cfg.about.map((a) => `${a.message} (${a.date})`).join('; ')}.`, width: '100%' },
  { file: 'stack', build: stack, alt: `Tech stack: ${cfg.stack.join(', ')}.`, width: '100%' },
  { file: 'stats', build: stats, alt: `GitHub stats${sampleNote}: ${data.totals.commits} commits, ${data.totals.pullRequests} pull requests, ${data.totals.issues} issues, ${data.totals.stars} stars, ${data.totals.repos} repositories.`, width: '49%' },
  { file: 'languages', build: languages, alt: `Languages${sampleNote}: ${languagePercents(data.languages).map((l) => `${l.name} ${l.pct}%`).join(', ')}.`, width: '49%' },
  { file: 'streak', build: streak, alt: `Contribution streak${sampleNote}: ${data.calendar.totalContributions} contributions in the last year.`, width: '100%' },
  { file: 'projects', build: projectsHeading, alt: 'Projects', width: '100%' },
  ...cfg.projects.map((p, i) => ({
    file: `project-${i + 1}`,
    build: (theme) => project(theme, p, i),
    alt: `${p.name}: ${p.description}`,
    href: p.url,
    width: '49%',
  })),
  ...cfg.links.map((l, i) => ({
    file: `link-${i + 1}`,
    build: (theme) => link(theme, l),
    alt: `${l.label}: ${l.url}`,
    href: l.url,
    width: '23%',
  })),
  { file: 'footer', build: footer, alt: 'git push origin main. Everything up-to-date.', width: '100%' },
];

const outDir = join(root, 'profile', 'cards');
await mkdir(outDir, { recursive: true });
const written = new Set();
const versions = {};

for (const card of builders) {
  for (const mode of ['light', 'dark']) {
    const theme = makeTheme(mode, cfg.theme[mode]);
    const svg = await card.build(theme).render(root);
    const name = `${card.file}-${mode}.svg`;
    await writeFile(join(outDir, name), svg);
    written.add(name);
    versions[name] = contentHash(svg);
  }
}

for (const file of await readdir(outDir)) {
  if (file.endsWith('.svg') && !written.has(file)) await unlink(join(outDir, file));
}

function picture(card) {
  const light = `profile/cards/${card.file}-light.svg?v=${versions[`${card.file}-light.svg`]}`;
  const dark = `profile/cards/${card.file}-dark.svg?v=${versions[`${card.file}-dark.svg`]}`;
  const img = `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="${dark}">
  <source media="(prefers-color-scheme: light)" srcset="${light}">
  <img src="${light}" alt="${esc(card.alt)}" width="${card.width}">
</picture>`;
  return card.href ? `<a href="${esc(card.href)}">${img}</a>` : img;
}

const rows = [];
let pair = [];
const flush = () => {
  if (!pair.length) return;
  rows.push(`<p align="center">\n${pair.join('\n')}\n</p>`);
  pair = [];
};

for (const card of builders) {
  if (card.width === '100%') {
    flush();
    rows.push(`<p align="center">\n${picture(card)}\n</p>`);
  } else {
    pair.push(picture(card));
    const limit = card.width === '23%' ? 4 : 2;
    if (pair.length === limit) flush();
  }
}
flush();

const readme = `${rows.join('\n\n')}\n`;
await writeFile(join(root, 'README.md'), readme);
console.log(`Rendered ${builders.length * 2} SVG cards and wrote README.md${data.sample ? ' with sample data badges' : ''}.`);
