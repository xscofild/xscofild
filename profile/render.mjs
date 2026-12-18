#!/usr/bin/env node
/**
 * Draw every profile card in light and dark, and write README.md.
 * Squares only, CSS keyframes only, JetBrains Mono embedded per card.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";
import {
  siPython, siJavascript, siSelenium, siPostman, siJunit5, siGradle, siMysql,
  siPostgresql, siFastapi, siDocker, siGithubactions, siLinux, siGit, siCisco,
  siGnubash, siGithub, siX,
} from "simple-icons";
import { buildPortrait } from "./portrait.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const REPO = dirname(ROOT);
const CARDS = join(ROOT, "cards");
const CYCLE = 12;

const THEMES = {
  dark: {
    id: "dark",
    card: "#140A0B",
    border: "#2E1A1C",
    text: "#FBF3EC",
    muted: "#A98F8B",
    accent: "#E1141A",
    bright: "#FF5A5E",
    empty: "#24100F",
    grid: "#221011",
    tile: "#1C1012",
    ramp: ["#24100F", "#5A0D12", "#9A1218", "#E1141A", "#FF5A5E"],
    portrait: ["#221011", "#4A0D12", "#6B1117", "#8F141B", "#B5161D", "#D91B22", "#F04E53", "#FF8588"],
  },
  light: {
    id: "light",
    card: "#FBF3EC",
    border: "#EAD3CC",
    text: "#1E0B0C",
    muted: "#7A5E5A",
    accent: "#E1141A",
    bright: "#E1141A",
    empty: "#F1E2DD",
    grid: "#EFE2DC",
    tile: "#FFF9F6",
    ramp: ["#F1E2DD", "#F7C6BF", "#F08A80", "#E1141A", "#9A0B10"],
    portrait: ["#EFE2DC", "#7A090D", "#A80D12", "#D4141A", "#E1423E", "#EA7A72", "#F2A8A0", "#F7D0CB"],
  },
};

const GLYPHS = {
  S: ["11111", "10000", "10000", "11111", "00001", "00001", "11111"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
};

const ICONS = {
  Java: { custom: "java", hex: "5382A1" },
  Python: siPython,
  JavaScript: siJavascript,
  Selenium: siSelenium,
  Postman: siPostman,
  "JUnit 5": siJunit5,
  Gradle: siGradle,
  MySQL: siMysql,
  PostgreSQL: siPostgresql,
  FastAPI: siFastapi,
  Docker: siDocker,
  "GitHub Actions": siGithubactions,
  Linux: siLinux,
  Git: siGit,
  Cisco: siCisco,
  Bash: siGnubash,
  GitHub: siGithub,
  X: siX,
  LinkedIn: { custom: "linkedin", hex: "0A66C2" },
};

const LANG_DOT = { Python: "#3776AB", Java: "#E76F00", Shell: "#4EAA25" };

const n = (value) => Math.round(value * 100) / 100;
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
}[char]));

function hash7(input) {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 7);
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let token = state;
    token = Math.imul(token ^ (token >>> 15), token | 1);
    token ^= token + Math.imul(token ^ (token >>> 7), token | 61);
    return ((token ^ (token >>> 14)) >>> 0) / 4294967296;
  };
}

function square(x, y, size, fill, radius = 1.5, extra = "") {
  const classMatch = String(extra).match(/class="([^"]*)"/);
  const cls = classMatch ? classMatch[1] : "sq";
  const rest = String(extra).replace(/class="[^"]*"/, "").trim();
  return `<rect class="${cls}" x="${n(x)}" y="${n(y)}" width="${n(size)}" height="${n(size)}" rx="${radius}" fill="${fill}" ${rest}/>`;
}

function iconMarkup(name, x, y, size, theme) {
  const icon = ICONS[name];
  if (!icon) return "";
  if (icon.custom === "java") {
    return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(size / 24)})">
      <path d="M6.4 9.4h8.4v7.6c0 1.5-1.3 2.6-3 2.6H9.4c-1.7 0-3-1.1-3-2.6V9.4z" fill="#5382A1"/>
      <path d="M14.6 10.2h1.7a2.7 2.7 0 0 1 0 5.4h-1.7" fill="none" stroke="#7BA3C4" stroke-width="1.4"/>
      <path d="M9 7.2c.4-1.1.8-1.5.8-2.5M11.4 6.8c.35-.9.7-1.3.7-2.2M13.5 7.4c.3-.8.6-1.1.6-1.9" fill="none" stroke="#E76F00" stroke-width="1.15" stroke-linecap="round"/>
    </g>`;
  }
  if (icon.custom === "linkedin") {
    return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(size / 24)})">
      <rect width="24" height="24" rx="4" fill="#0A66C2"/>
      <rect x="5" y="9.3" width="2.7" height="9" fill="#fff"/>
      <rect x="5" y="5" width="2.7" height="2.7" rx="0.4" fill="#fff"/>
      <path d="M10.4 9.3h2.5v1.25c.55-.85 1.5-1.55 3.05-1.55 2.15 0 3.3 1.35 3.3 3.9v5.3h-2.7v-4.7c0-1.25-.45-2.05-1.55-2.05-1.05 0-1.65.75-1.65 2.05v4.7h-2.7V9.3z" fill="#fff"/>
    </g>`;
  }
  const mono = ["000000", "181717", "FFFFFF"].includes(String(icon.hex).toUpperCase());
  const color = mono ? (theme.id === "dark" ? "#FBF3EC" : "#1E0B0C") : `#${icon.hex}`;
  return `<svg x="${n(x)}" y="${n(y)}" width="${n(size)}" height="${n(size)}" viewBox="0 0 24 24"><path fill="${color}" d="${esc(icon.path)}"/></svg>`;
}

const regularFont = await readFile(join(ROOT, "fonts", "JetBrainsMono-Regular.ttf"));
const boldFont = await readFile(join(ROOT, "fonts", "JetBrainsMono-Bold.ttf"));
const fontCache = new Map();

async function fontCss(text) {
  const key = [...new Set(text)].sort().join("");
  if (!fontCache.has(key)) {
    const [regular, bold] = await Promise.all([
      subsetFont(regularFont, key, { targetFormat: "woff2" }),
      subsetFont(boldFont, key, { targetFormat: "woff2" }),
    ]);
    fontCache.set(key, {
      regular: Buffer.from(regular).toString("base64"),
      bold: Buffer.from(bold).toString("base64"),
    });
  }
  const font = fontCache.get(key);
  return `@font-face{font-family:"JB";font-weight:400;font-style:normal;src:url("data:font/woff2;base64,${font.regular}") format("woff2");}
@font-face{font-family:"JB";font-weight:700;font-style:normal;src:url("data:font/woff2;base64,${font.bold}") format("woff2");}`;
}

async function svgDoc({ theme, width, height, title, body, text, css }) {
  const fonts = await fontCss(`${text} ${title}`);
  const doc = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
<title>${esc(title)}</title>
<defs><style><![CDATA[
${fonts}
text{font-family:"JB",ui-monospace,monospace;fill:${theme.text}}
.muted{fill:${theme.muted}}
.accent{fill:${theme.accent}}
.bold{font-weight:700}
.sq{transform-box:fill-box;transform-origin:center}
${css}
@media (prefers-reduced-motion: reduce){*{animation:none !important}}
]]></style></defs>
<rect width="${width}" height="${height}" rx="18" fill="${theme.card}" stroke="${theme.border}"/>
${body}
</svg>
`;
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(doc)) throw new Error(`Email slipped into ${title}`);
  return doc;
}

const POP = `
@keyframes pop{0%,4%{opacity:0;transform:scale(.35)}14%,78%{opacity:1;transform:none}90%,100%{opacity:0;transform:scale(.5)}}
.cell{opacity:1;animation:pop ${CYCLE}s linear infinite both}`;

function headerCard(theme, config, levels) {
  const width = 1280;
  const height = 420;
  const cell = 7;
  const gap = 2;
  const pitch = cell + gap;
  const originX = 36;
  const originY = 30;
  const parts = [];
  for (let y = 0; y < 40; y += 1) {
    for (let x = 0; x < 40; x += 1) {
      const level = levels[y * 40 + x] || 0;
      const delay = (x * 22 + y * 5) / 1000;
      parts.push(square(
        originX + x * pitch,
        originY + y * pitch,
        cell,
        theme.portrait[level],
        1.5,
        `class="sq cell" style="animation-delay:${delay}s"`,
      ));
    }
  }

  const nameX = 420;
  const nameY = 62;
  const nameCell = 16;
  const nameGap = 3;
  const namePitch = nameCell + nameGap;
  const pad = 2;
  const rand = mulberry32(0x5e4d);
  let column = 0;
  const columns = [];
  for (const letter of config.name) {
    const glyph = GLYPHS[letter];
    columns.push({ glyph, column });
    column += glyph[0].length + 1;
  }
  const cols = column - 1;
  const rows = 7;
  const framedCols = cols + pad * 2;
  const framedRows = rows + pad * 2;
  parts.push(`<defs><filter id="letterglow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="0" stdDeviation="1.3" flood-color="#E1141A" flood-opacity="0.8"/></filter></defs>`);
  for (let row = 0; row < framedRows; row += 1) {
    for (let col = 0; col < framedCols; col += 1) {
      parts.push(square(nameX + col * namePitch, nameY + row * namePitch, nameCell, theme.grid, 2));
    }
  }
  columns.forEach(({ glyph, column: start }) => {
    for (let row = 0; row < glyph.length; row += 1) {
      for (let col = 0; col < glyph[row].length; col += 1) {
        const x = nameX + (start + pad + col) * namePitch;
        const y = nameY + (row + pad) * namePitch;
        if (glyph[row][col] === "1") {
          const delay = (start + col) * 0.035;
          parts.push(square(x, y, nameCell, "#E1141A", 2, `class="sq letter" filter="url(#letterglow)" style="animation-delay:${delay}s"`));
        } else if (rand() < 0.22) {
          parts.push(square(x, y, nameCell, theme.ramp[1 + (rand() > 0.5 ? 1 : 0)], 2, `class="sq noise" opacity="0"`));
        }
      }
    }
  });
  const gridWidth = framedCols * namePitch - nameGap;
  parts.push(`<rect class="sweep" x="${nameX}" y="${nameY + pad * namePitch}" width="28" height="${rows * namePitch - nameGap}" fill="${theme.id === "dark" ? "#FFD0D0" : "#FFFFFF"}" opacity="0"/>`);

  const textY = nameY + framedRows * namePitch + 28;
  parts.push(`<text class="bold" x="${nameX}" y="${textY}" font-size="20">${esc(config.role)}</text>`);
  parts.push(`<circle cx="${nameX + 5}" cy="${textY + 28}" r="4" fill="${theme.accent}"/>`);
  parts.push(`<text class="muted" x="${nameX + 16}" y="${textY + 33}" font-size="16">${esc(config.location)}</text>`);

  const css = `
${POP}
.letter{opacity:1;animation:spell ${CYCLE}s linear infinite both}
.noise{opacity:0;animation:noise ${CYCLE}s linear infinite both}
.sweep{animation:sweep ${CYCLE}s linear infinite}
@keyframes spell{0%,8%{opacity:0;transform:scale(.4)}20%{opacity:1;transform:none}46%{opacity:1}52%{opacity:.8}60%,76%{opacity:1;transform:none}90%,100%{opacity:0;transform:scale(.45)}}
@keyframes noise{0%,18%{opacity:.9}32%,100%{opacity:0}}
@keyframes sweep{0%,42%{transform:translateX(0);opacity:0}50%{opacity:.35}66%{transform:translateX(${gridWidth}px);opacity:0}100%{opacity:0}}`;
  return {
    width, height,
    title: `${config.name} — ${config.role} — ${config.location}`,
    text: `${config.name} ${config.role} ${config.location}`,
    body: parts.join("\n"),
    css,
  };
}

function aboutCard(theme, config) {
  const width = 1280;
  const height = 292;
  const first = 78;
  const step = 34;
  const last = first + (config.about.length - 1) * step;
  const parts = [
    square(28, 30, 10, theme.accent, 2),
    `<text class="bold accent" x="46" y="40" font-size="15">about</text>`,
    `<text class="muted" x="112" y="40" font-size="15">git log --graph</text>`,
    `<line class="branch" x1="33" y1="${first - 4}" x2="33" y2="${last - 4}" stroke="${theme.accent}" stroke-width="2" stroke-dasharray="${last - first}" stroke-dashoffset="0"/>`,
  ];
  config.about.forEach((entry, index) => {
    const y = first + index * step;
    const delay = 0.25 + index * 0.28;
    const digest = hash7(entry.message);
    const messageX = entry.head ? 292 : 136;
    parts.push(`<circle class="row" cx="33" cy="${y - 4}" r="4.5" fill="${theme.accent}" style="animation-delay:${delay}s"/>`);
    parts.push(`<text class="row accent" x="52" y="${y}" font-size="14" style="animation-delay:${delay}s">${digest}</text>`);
    if (entry.head) {
      parts.push(`<text class="row accent" x="128" y="${y}" font-size="14" style="animation-delay:${delay}s">(HEAD -&gt; main)</text>`);
    }
    parts.push(`<text class="row" x="${messageX}" y="${y}" font-size="14" style="animation-delay:${delay}s">${esc(entry.message)}</text>`);
    parts.push(`<text class="row muted" x="1248" y="${y}" font-size="14" text-anchor="end" style="animation-delay:${delay}s">${esc(entry.date)}</text>`);
  });
  const css = `
.row{opacity:1;animation:row ${CYCLE}s ease-in-out infinite both}
.branch{animation:draw ${CYCLE}s ease-in-out infinite}
@keyframes row{0%,6%{opacity:0}16%,78%{opacity:1}90%,100%{opacity:0}}
@keyframes draw{0%{stroke-dashoffset:${last - first}}28%,78%{stroke-dashoffset:0}92%,100%{stroke-dashoffset:${last - first}}}`;
  return {
    width, height,
    title: `About ${config.username}`,
    text: config.about.map((entry) => `${entry.message} ${entry.date} HEAD -> main`).join(" "),
    body: parts.join("\n"),
    css,
  };
}

function stackCard(theme, config) {
  const width = 1280;
  const tile = 104;
  const gapX = 18;
  const rowGap = 28;
  const labelGap = 22;
  const cols = 8;
  const group = cols * tile + (cols - 1) * gapX;
  const originX = (width - group) / 2;
  const originY = 78;
  const height = originY + 2 * (tile + labelGap) + rowGap + 28;
  const parts = [
    square(28, 28, 10, theme.accent, 2),
    `<text class="bold accent" x="46" y="38" font-size="15">stack</text>`,
    `<text class="muted" x="112" y="38" font-size="15">ls ~/stack | wc -l  ${config.stack.length}</text>`,
  ];
  config.stack.forEach((name, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = originX + col * (tile + gapX);
    const y = originY + row * (tile + labelGap + rowGap);
    const delay = index * 0.09;
    const logo = 46;
    parts.push(`<g class="tile" style="animation-delay:${delay}s">
      <rect x="${n(x)}" y="${n(y)}" width="${tile}" height="${tile}" rx="18" fill="${theme.tile}" stroke="${theme.border}"/>
      ${iconMarkup(name, x + (tile - logo) / 2, y + (tile - logo) / 2 - 2, logo, theme)}
      <text x="${n(x + tile / 2)}" y="${n(y + tile + 18)}" font-size="13" text-anchor="middle">${esc(name === "GitHub Actions" ? "Actions" : name)}</text>
    </g>`);
  });
  const css = `
.tile{opacity:1;transform-box:fill-box;transform-origin:center;animation:tile ${CYCLE}s ease-in-out infinite both}
@keyframes tile{0%,3%{opacity:0;transform:scale(.72)}12%,78%{opacity:1;transform:none}90%,100%{opacity:0;transform:scale(.86)}}`;
  return {
    width, height,
    title: `Stack of ${config.stack.length} tools`,
    text: `stack ls ~/stack wc -l ${config.stack.join(" ")} Actions`,
    body: parts.join("\n"),
    css,
  };
}

function towerUnits(value, max) {
  if (value <= 0) return 1;
  const curved = Math.log(value + 1) / Math.log(max + 1);
  return Math.max(1, Math.min(6, Math.round(1 + curved * 5)));
}

function statsCard(theme, data) {
  const width = 630;
  const height = 300;
  const metrics = [
    ["Commits", data.commits],
    ["PRs", data.pullRequests],
    ["Issues", data.issues],
    ["Stars", data.stars],
    ["Repos", data.publicRepos],
  ];
  const max = Math.max(...metrics.map(([, value]) => value), 1);
  const parts = [
    square(24, 26, 10, theme.accent, 2),
    `<text class="bold accent" x="42" y="36" font-size="15">stats</text>`,
  ];
  const bottom = 214;
  const cell = 16;
  const pitch = 19;
  metrics.forEach(([label, value], index) => {
    const cx = 78 + index * 112;
    const units = towerUnits(value, max);
    for (let step = 0; step < units; step += 1) {
      const level = Math.min(4, 1 + Math.floor((step / units) * 4));
      const y = bottom - (step + 1) * pitch;
      parts.push(square(cx - cell / 2, y, cell, theme.ramp[level], 2, `class="sq cell" style="animation-delay:${index * 0.12 + (units - step) * 0.06}s"`));
    }
    parts.push(`<text class="bold" x="${cx}" y="72" font-size="28" text-anchor="middle">${value}</text>`);
    parts.push(`<text class="muted" x="${cx}" y="262" font-size="12" text-anchor="middle">${esc(label)}</text>`);
  });
  return {
    width, height,
    title: `GitHub stats for ${data.username || "xscofild"}`,
    text: metrics.map(([label, value]) => `${label} ${value}`).join(" "),
    body: parts.join("\n"),
    css: POP,
  };
}

function languagesCard(theme, data) {
  const width = 630;
  const height = 300;
  const cell = 18;
  const pitch = 21;
  const originX = 28;
  const originY = 64;
  const parts = [
    square(24, 26, 10, theme.accent, 2),
    `<text class="bold accent" x="42" y="36" font-size="15">languages</text>`,
    `<text class="muted" x="150" y="36" font-size="13">1 square = 1%</text>`,
  ];
  const cells = [];
  data.languages.forEach((language, index) => {
    for (let count = 0; count < language.squares; count += 1) cells.push(index);
  });
  while (cells.length < 100) cells.push(-1);
  const palette = [theme.accent, theme.bright, theme.ramp[2], theme.ramp[3], theme.ramp[1]];
  cells.slice(0, 100).forEach((languageIndex, index) => {
    const fill = languageIndex < 0 ? theme.empty : palette[languageIndex % palette.length];
    parts.push(square(
      originX + (index % 10) * pitch,
      originY + Math.floor(index / 10) * pitch,
      cell,
      fill,
      2,
      `class="sq cell" style="animation-delay:${index * 0.012}s"`,
    ));
  });
  data.languages.forEach((language, index) => {
    const y = 78 + index * 28;
    parts.push(square(268, y - 10, 12, palette[index % palette.length], 2));
    parts.push(`<text x="288" y="${y}" font-size="14">${esc(language.name)}</text>`);
    parts.push(`<text class="muted" x="602" y="${y}" font-size="14" text-anchor="end">${language.percent.toFixed(1)}%</text>`);
  });
  return {
    width, height,
    title: "Languages",
    text: data.languages.map((language) => `${language.name} ${language.percent}%`).join(" "),
    body: parts.join("\n"),
    css: POP,
  };
}

function formatRange(start, end) {
  if (!start) return "";
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const label = (iso) => `${month[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;
  return start === end ? label(start) : `${label(start)} – ${label(end)}`;
}

function streakCard(theme, data) {
  const width = 1280;
  const height = 292;
  const weeks = data.contributions.weeks;
  const cell = 11;
  const gap = 3;
  const pitch = cell + gap;
  const originX = 36;
  const originY = 64;
  const parts = [
    square(28, 26, 10, theme.accent, 2),
    `<text class="bold accent" x="46" y="36" font-size="15">streak</text>`,
  ];
  const hot = new Set();
  const { longest } = data.contributions;
  if (longest.start) {
    weeks.flat().forEach((day) => {
      if (day && day.count > 0 && day.date >= longest.start && day.date <= longest.end) hot.add(day.date);
    });
  }
  weeks.forEach((week, column) => {
    week.forEach((day, row) => {
      if (!day) return;
      const glow = hot.has(day.date);
      const order = [...hot].sort().indexOf(day.date);
      parts.push(square(
        originX + column * pitch,
        originY + row * pitch,
        cell,
        theme.ramp[Math.min(4, day.level)],
        2,
        glow
          ? `class="sq hot" stroke="${theme.bright}" stroke-width="1.2" style="animation-delay:${1.4 + order * 0.12}s"`
          : `class="sq cell" style="animation-delay:${column * 0.02}s"`,
      ));
    });
  });
  const panel = 860;
  const calls = [
    [String(data.contributions.total), "contributions", "last year"],
    [String(data.contributions.current.days), data.contributions.current.days === 1 ? "day" : "days", "current streak"],
    [String(longest.days), longest.days === 1 ? "day" : "days", "longest streak"],
  ];
  calls.forEach(([value, unit, label], index) => {
    const y = 78 + index * 68;
    parts.push(`<text class="bold" x="${panel}" y="${y}" font-size="28">${esc(value)} <tspan class="muted" font-size="14" font-weight="400">${esc(unit)}</tspan></text>`);
    parts.push(`<text class="muted" x="${panel}" y="${y + 22}" font-size="13">${esc(label)}</text>`);
  });
  parts.push(`<text class="muted" x="${panel}" y="268" font-size="12">${esc(formatRange(longest.start, longest.end))}</text>`);
  const css = `
${POP}
.hot{opacity:1;animation:hot 2.4s ease-in-out infinite}
@keyframes hot{0%,100%{stroke-opacity:.25}50%{stroke-opacity:1}}`;
  return {
    width, height,
    title: "Contribution streak",
    text: `streak contributions days current longest ${formatRange(longest.start, longest.end)} ${data.contributions.total}`,
    body: parts.join("\n"),
    css,
  };
}

function projectsHeading(theme) {
  return {
    width: 1280,
    height: 72,
    title: "Projects",
    text: "projects",
    body: `${square(28, 30, 10, theme.accent, 2)}<text class="bold accent" x="46" y="40" font-size="15">projects</text>`,
    css: "",
  };
}

function splitDescription(text) {
  if (text.length <= 62) return [text];
  const cut = text.lastIndexOf(" ", 58);
  const at = cut > 24 ? cut : 58;
  return [text.slice(0, at), text.slice(at).trim()];
}

function projectCard(theme, project) {
  const width = 630;
  const height = 196;
  const lines = splitDescription(project.description);
  const parts = [
    `<circle cx="32" cy="36" r="5" fill="${LANG_DOT[project.language] || theme.accent}"/>`,
    `<text class="muted" x="46" y="41" font-size="13">${esc(project.language)}</text>`,
    `<text class="bold" x="28" y="78" font-size="20">${esc(project.repo)}</text>`,
  ];
  lines.forEach((line, index) => {
    parts.push(`<text class="muted" x="28" y="${112 + index * 20}" font-size="13">${esc(line)}</text>`);
  });
  project.tags.forEach((tag, index) => {
    const x = 28 + index * 132;
    parts.push(square(x, 158, 8, theme.accent, 2));
    parts.push(`<text x="${x + 14}" y="166" font-size="13">${esc(tag)}</text>`);
  });
  return {
    width, height,
    title: project.repo,
    text: `${project.repo} ${project.description} ${project.language} ${project.tags.join(" ")}`,
    body: parts.join("\n"),
    css: POP,
  };
}

function linkCard(theme, link) {
  const width = 400;
  const height = 96;
  const body = `<rect x="1" y="1" width="398" height="94" rx="18" fill="${theme.tile}" stroke="${theme.border}"/>
    ${iconMarkup(link.label, 28, 26, 44, theme)}
    <text class="bold" x="88" y="56" font-size="22">${esc(link.label)}</text>`;
  const css = `
.popin{opacity:1;transform-box:fill-box;transform-origin:center;animation:popin ${CYCLE}s ease-in-out infinite both}
@keyframes popin{0%,8%{opacity:0;transform:translateY(8px)}20%,80%{opacity:1;transform:none}92%,100%{opacity:0}}`;
  return {
    width, height,
    title: link.label,
    text: link.label,
    body: `<g class="popin">${body}</g>`,
    css,
  };
}

function footerCard(theme) {
  const width = 1280;
  const height = 148;
  const count = 42;
  const size = 14;
  const pitch = 18;
  const bar = [];
  for (let index = 0; index < count; index += 1) {
    const level = index > count - 5 ? 4 : index > count * 0.65 ? 3 : 2;
    bar.push(square(36 + index * pitch, 68, size, theme.ramp[level], 2, `class="sq bar" style="animation-delay:${0.4 + index * 0.035}s"`));
  }
  const body = `<text x="36" y="40" font-size="16"><tspan class="accent">$</tspan> git push origin main</text>
    ${bar.join("")}
    <text class="status bold" x="36" y="118" font-size="16">Everything up-to-date</text>`;
  const css = `
.bar{opacity:1;animation:fill ${CYCLE}s linear infinite both}
.status{opacity:1;animation:status ${CYCLE}s linear infinite both}
@keyframes fill{0%,10%{opacity:.15;transform:scale(.7)}22%,80%{opacity:1;transform:none}92%,100%{opacity:.15}}
@keyframes status{0%,48%{opacity:0}58%,82%{opacity:1}92%,100%{opacity:0}}`;
  return {
    width, height,
    title: "git push origin main",
    text: "$ git push origin main Everything up-to-date",
    body,
    css,
  };
}

function picture(file, alt, width) {
  return `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${file}-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="profile/cards/${file}-light.svg">
  <img alt="${esc(alt)}" src="profile/cards/${file}-dark.svg" width="${width}">
</picture>`;
}

function readme(config) {
  const projects = config.projects.map((project, index) => `  <a href="${project.url}">
    ${picture(`project-${index + 1}`, `${project.repo} — ${project.description}`, "49%")}
  </a>`).join("\n");
  const links = config.links.map((link) => `  <a href="${link.url}">
    ${picture(`link-${link.label.toLowerCase()}`, link.label, "31%")}
  </a>`).join("\n");
  return `<div align="center">

${picture("header", `${config.name}, ${config.role}, ${config.location}`, "100%")}

<br>

${picture("about", "Git log of education and QA experience", "100%")}

<br>

${picture("stack", `Tools: ${config.stack.join(", ")}`, "100%")}

<br>

${picture("stats", "GitHub commits, pull requests, issues, stars, and repositories", "49%")}
${picture("languages", "Public repository languages, one square per percent", "49%")}

<br>

${picture("streak", "Contribution graph with current and longest streaks", "100%")}

<br>

${picture("projects", "Projects", "100%")}

<br>

${projects}

<br>

${links}

<br>

${picture("footer", "git push origin main. Everything up-to-date.", "100%")}

</div>
`;
}

const FALLBACK = {
  username: "xscofild",
  commits: 233,
  pullRequests: 7,
  issues: 0,
  stars: 8,
  publicRepos: 19,
  followers: 3,
  languages: [
    { name: "HTML", percent: 36.5, squares: 37 },
    { name: "Python", percent: 25.3, squares: 25 },
    { name: "Java", percent: 19.4, squares: 19 },
    { name: "JavaScript", percent: 16.7, squares: 17 },
    { name: "CSS", percent: 2.1, squares: 2 },
  ],
  contributions: {
    total: 257,
    current: { days: 1, start: "2026-12-18", end: "2026-12-18" },
    longest: { days: 4, start: "2026-03-15", end: "2026-03-18" },
    weeks: [],
  },
};

async function loadData() {
  try {
    return JSON.parse(await readFile(join(ROOT, "data", "github.json"), "utf8"));
  } catch {
    console.log("No profile/data/github.json. Using the last known public totals.");
    return FALLBACK;
  }
}

async function main() {
  const config = JSON.parse(await readFile(join(ROOT, "config.json"), "utf8"));
  const data = await loadData();
  const levels = await buildPortrait(join(ROOT, "avatar.jpg"));
  await mkdir(CARDS, { recursive: true });
  const only = process.argv.includes("--only")
    ? new Set(process.argv.slice(process.argv.indexOf("--only") + 1))
    : null;
  const specs = [
    ["header", (theme) => headerCard(theme, config, levels)],
    ["about", (theme) => aboutCard(theme, config)],
    ["stack", (theme) => stackCard(theme, config)],
    ["stats", (theme) => statsCard(theme, data)],
    ["languages", (theme) => languagesCard(theme, data)],
    ["streak", (theme) => streakCard(theme, data)],
    ["projects", (theme) => projectsHeading(theme)],
    ...config.projects.map((project, index) => [`project-${index + 1}`, (theme) => projectCard(theme, project)]),
    ...config.links.map((link) => [`link-${link.label.toLowerCase()}`, (theme) => linkCard(theme, link)]),
    ["footer", (theme) => footerCard(theme)],
  ];
  for (const theme of Object.values(THEMES)) {
    for (const [name, build] of specs) {
      if (only && !only.has(name)) continue;
      const spec = build(theme);
      const doc = await svgDoc({ theme, ...spec });
      await writeFile(join(CARDS, `${name}-${theme.id}.svg`), doc);
    }
  }
  await writeFile(join(REPO, "README.md"), readme(config));
  const written = only ? [...only].length * 2 : specs.length * 2;
  console.log(`Rendered ${written} cards into profile/cards/`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
