#!/usr/bin/env node
/**
 * Animated contribution-square profile cards for xscofild.
 * Node 22+, no dependencies. The portrait is read from portrait-data.json
 * so the daily workflow does not need an image decoder.
 *
 *   node scripts/generate.mjs
 *
 * Writes assets/*-{dark,light}.svg and scripts/github-data.json.
 * Output is deterministic for a given GitHub payload, so the workflow
 * commits only when the numbers actually change.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ASSETS = join(ROOT, "assets");
const USER = "xscofild";
const CYCLE = 14;

const THEMES = {
  dark: {
    id: "dark",
    canvas: "#0D1117",
    surface: "#161B22",
    border: "#30363D",
    text: "#E6EDF3",
    muted: "#8B949E",
    ramp: ["#161B22", "#064E3B", "#059669", "#10B981", "#00FF88"],
    // Portrait keeps dark pixels dark and the face bright.
    portrait: ["#161B22", "#064E3B", "#059669", "#10B981", "#00FF88"],
    accent: "#22D3EE",
    langs: ["#00FF88", "#22D3EE", "#10B981", "#34D399", "#059669", "#67E8F9", "#6EE7B7"],
  },
  light: {
    id: "light",
    canvas: "#FFFFFF",
    surface: "#F6F8FA",
    border: "#D0D7DE",
    text: "#1F2328",
    muted: "#656D76",
    ramp: ["#EBEDF0", "#A7F3D0", "#34D399", "#059669", "#047857"],
    // Same greens, reversed so the black suit stays dark on a white card.
    portrait: ["#EBEDF0", "#047857", "#059669", "#34D399", "#A7F3D0"],
    accent: "#0284C7",
    langs: ["#047857", "#0284C7", "#059669", "#0F766E", "#0369A1", "#065F46", "#0E7490"],
  },
};

const NAME = "SERDAR";
const GLYPHS = {
  S: ["11111", "10000", "10000", "11111", "00001", "00001", "11111"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
};

const MILESTONES = [
  ["2027", "feat(edu): admitted to M.Sc. Web Engineering @ TU Chemnitz (start Apr 2027)"],
  ["2026", "feat(qa): AQA Internship @ UpTeam GmbH, Berlin (Apr–May 2026 · Onyx Spring Boot + MySQL)"],
  ["2025", "chore(edu): QA Manual & Automation Tester @ AIT TR GmbH (960 UE + 160h · Diploma)"],
  ["2024", "sec(cert): Google Cybersecurity Professional & Google AI Essentials"],
  ["2018", "grad(bsc): B.Sc. Telecommunications @ NTU KhPI (240 ECTS · Thesis 97/100) + Cisco NA"],
  ["2013", "init(sec): InfoSec in Telecommunications @ BSUIR, Minsk (2013–2015, studies)"],
];

const STACK = [
  "Java 17", "Selenium", "REST Assured", "TestNG / JUnit 5",
  "Python", "FastAPI", "SQL / MySQL", "PostgreSQL",
  "Postman / Newman", "Gradle / Maven", "GitHub Actions", "Docker",
  "Linux / Bash", "JavaScript", "OkHttp / JDBC", "Cisco / TCP-IP",
];

const PROJECTS = [
  {
    file: "project-1",
    index: "01",
    repo: "germany-visa-navigator-oss",
    href: "https://github.com/xscofild/germany-visa-navigator-oss",
    stack: "Python · FastAPI · pytest · CI",
    blurb: "Local German visa eligibility rule engine & PDF export",
  },
  {
    file: "project-2",
    index: "02",
    repo: "QA76m_PhonebookAPI",
    href: "https://github.com/xscofild/QA76m_PhonebookAPI",
    stack: "Java 17 · OkHttp · TestNG · Gradle",
    blurb: "API test automation framework with DTOs & token auth",
  },
  {
    file: "project-3",
    index: "03",
    repo: "QA76m_DemoQA_POM",
    href: "https://github.com/xscofild/QA76m_DemoQA_POM",
    stack: "Java · Selenium · JUnit 5 · AssertJ",
    blurb: "Page Object Model UI automation across forms & widgets",
  },
  {
    file: "project-4",
    index: "04",
    repo: "EVA-Cloud-Infrastructure",
    href: "https://github.com/xscofild/EVA-Cloud-Infrastructure",
    stack: "GitHub Actions · PostgreSQL · Chromium",
    blurb: "Synthetic DB & browser smoke tests on CI runners",
  },
];

const BUTTONS = [
  { file: "btn-linkedin", label: "LinkedIn", href: "https://www.linkedin.com/in/serdarkerimov/" },
  { file: "btn-x", label: "X", href: "https://x.com/SerdarKerimovvv" },
  { file: "btn-github", label: "GitHub", href: "https://github.com/xscofild" },
];

const FALLBACK = {
  commits: 233,
  pullRequests: 7,
  issues: 0,
  stars: 8,
  publicRepos: 19,
  languages: [
    { name: "HTML", percent: 36.5, squares: 37 },
    { name: "Python", percent: 25.3, squares: 25 },
    { name: "Java", percent: 19.4, squares: 19 },
    { name: "JavaScript", percent: 16.7, squares: 17 },
    { name: "CSS", percent: 2.1, squares: 2 },
  ],
};

const n = (value) => {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
};

const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
}[char]));

const fmt = (value) => new Intl.NumberFormat("en-US").format(value);

function shortHash(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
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

function css(theme, extra) {
  return `<style><![CDATA[
.sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; }
.mono { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; }
.sq { transform-box: fill-box; transform-origin: center; }
${extra}
@media (prefers-reduced-motion: reduce) {
  .sq, .pop, .row, .branch, .glint, .status, .hot, .pip { animation: none !important; }
}
]]></style>`;
}

function shell(theme, width, height, title, body, extraCss) {
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
<title>${esc(title)}</title>
${css(theme, extraCss)}
<defs>
  <clipPath id="card"><rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="16"/></clipPath>
</defs>
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="16" fill="${theme.surface}" stroke="${theme.border}"/>
<g clip-path="url(#card)">
${body}
</g>
</svg>
`;
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(svg)) {
    throw new Error(`Refusing to write ${title}: output contains an email address`);
  }
  return svg;
}

function square(x, y, size, fill, attrs = "") {
  const radius = Math.max(0.8, Math.round(size * 0.22 * 100) / 100);
  const classMatch = attrs.match(/class="([^"]*)"/);
  const cls = classMatch ? classMatch[1] : "sq";
  const rest = attrs.replace(/class="[^"]*"/, "").trim();
  return `<rect class="${cls}" x="${n(x)}" y="${n(y)}" width="${n(size)}" height="${n(size)}" rx="${radius}" fill="${fill}" ${rest}/>`;
}

function glyphOrigin(count) {
  let column = 0;
  for (let index = 0; index < count; index += 1) {
    column += GLYPHS[NAME[index]][0].length + 1;
  }
  return column;
}

function label(theme, x, y, text) {
  const pip = [1, 2, 3, 4].map((level, index) => square(x + index * 8, y - 9, 6, theme.ramp[level])).join("");
  return `${pip}<text class="mono" x="${n(x + 38)}" y="${n(y)}" fill="${theme.muted}" font-size="12" font-weight="600" letter-spacing="0.14em">${esc(text)}</text>`;
}

function kickerRight(theme, x, y, text) {
  return `<text class="mono" x="${n(x)}" y="${n(y)}" fill="${theme.muted}" font-size="12" text-anchor="end">${esc(text)}</text>`;
}

const REVEAL = `
@keyframes reveal {
  0%, 5% { opacity: 0; transform: scale(0.45); }
  16%, 76% { opacity: 1; transform: none; }
  88%, 100% { opacity: 0; transform: scale(0.6); }
}
.sq { opacity: 1; animation: reveal ${CYCLE}s linear infinite both; }`;

async function loadPortrait() {
  const payload = JSON.parse(await readFile(join(ROOT, "scripts", "portrait-data.json"), "utf8"));
  if (!Array.isArray(payload.rows) || payload.rows.length !== 40) {
    throw new Error("portrait-data.json must contain 40 rows");
  }
  return payload.rows.map((row, index) => {
    if (row.length !== 40) throw new Error(`portrait row ${index} is ${row.length} cells`);
    return [...row].map((cell) => Number(cell));
  });
}

function buildHeader(theme, portrait) {
  const width = 850;
  const height = 250;
  const originX = 24;
  const originY = 25;
  const cell = 4;
  const gap = 1;
  const pitch = cell + gap;
  const parts = [];
  portrait.forEach((row, y) => {
    row.forEach((level, x) => {
      if (!level) return;
      const delay = (x * 28 + y * 6) / 1000;
      parts.push(square(
        originX + x * pitch,
        originY + y * pitch,
        cell,
        theme.portrait[level],
        `style="animation-delay:${delay}s"`,
      ));
    });
  });

  const nameX = 236;
  const nameY = 46;
  const nameCell = 14;
  const nameGap = 2;
  const namePitch = nameCell + nameGap;
  const rand = mulberry32(0x5e4da7);
  for (let glyphIndex = 0; glyphIndex < NAME.length; glyphIndex += 1) {
    const glyph = GLYPHS[NAME[glyphIndex]];
    const rows = glyph.length;
    const cols = glyph[0].length;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const x = nameX + (glyphOrigin(glyphIndex) + col) * namePitch;
        const y = nameY + row * namePitch;
        if (glyph[row][col] === "1") {
          const delay = (glyphOrigin(glyphIndex) + col) * 0.045;
          parts.push(square(x, y, nameCell, theme.ramp[4], `class="sq letter" style="animation-delay:${delay}s"`));
        } else if (rand() < 0.34) {
          const level = rand() > 0.5 ? 2 : 1;
          parts.push(square(x, y, nameCell, theme.ramp[level], `class="sq noise" opacity="0"`));
        }
      }
    }
  }
  const wordCols = glyphOrigin(NAME.length);
  const cursorX = nameX + wordCols * namePitch;
  parts.push(square(cursorX, nameY, nameCell, theme.accent, `class="sq cursor"`));
  parts.push(`<rect class="glint" x="${n(nameX)}" y="${n(nameY)}" width="18" height="${n(7 * namePitch - nameGap)}" fill="${theme.accent}" opacity="0"/>`);

  parts.push(label(theme, nameX, 30, "WHOAMI"));
  parts.push(kickerRight(theme, width - 28, 30, USER));
  parts.push(`<text class="sans" x="${nameX}" y="196" fill="${theme.text}" font-size="15" font-weight="650">${esc("QA Automation Engineer · M.Sc. Web Engineering (TU Chemnitz)")}</text>`);
  parts.push(flag(nameX, 206));
  parts.push(`<text class="sans" x="${nameX + 20}" y="220" fill="${theme.muted}" font-size="13">${esc("Chemnitz, Germany · API & UI Automation · InfoSec & Telecom")}</text>`);

  const extra = `
${REVEAL}
.letter { opacity: 1; animation: spell ${CYCLE}s linear infinite both; }
.noise { opacity: 0; animation: noise ${CYCLE}s linear infinite both; }
.cursor { animation: blink 1.15s steps(1, end) infinite; }
.glint { animation: sweep ${CYCLE}s linear infinite; }
@keyframes spell {
  0%, 10% { opacity: 0; transform: scale(0.35); }
  22%, 74% { opacity: 1; transform: none; }
  88%, 100% { opacity: 0; transform: scale(0.4); }
}
@keyframes noise {
  0%, 16% { opacity: 0.95; }
  30%, 100% { opacity: 0; }
}
@keyframes blink { 0%, 46% { opacity: 1; } 50%, 96% { opacity: 0; } 100% { opacity: 1; } }
@keyframes sweep {
  0%, 38% { transform: translateX(0); opacity: 0; }
  46% { opacity: 0.45; }
  64% { transform: translateX(${wordCols * namePitch}px); opacity: 0; }
  100% { opacity: 0; }
}`;
  return shell(
    theme,
    width,
    height,
    "Serdar Kerimov — QA Automation Engineer · M.Sc. Web Engineering (TU Chemnitz) · Chemnitz, Germany",
    parts.join("\n"),
    extra,
  );
}

function flag(x, y) {
  return `<g>
<rect x="${n(x)}" y="${n(y)}" width="13" height="3.1" rx="0.6" fill="#1A1A1A"/>
<rect x="${n(x)}" y="${n(y + 3.6)}" width="13" height="3.1" fill="#DD0000"/>
<rect x="${n(x)}" y="${n(y + 7.2)}" width="13" height="3.1" rx="0.6" fill="#FFCE00"/>
</g>`;
}

function buildAbout(theme) {
  const width = 850;
  const height = 276;
  const first = 58;
  const step = 34;
  const graphX = 30;
  const last = first + (MILESTONES.length - 1) * step;
  const length = last - first;
  const parts = [
    label(theme, 22, 30, "GIT LOG"),
    kickerRight(theme, width - 28, 30, "git log --graph --oneline"),
    `<line class="branch" x1="${graphX}" y1="${first}" x2="${graphX}" y2="${last}" stroke="${theme.accent}" stroke-width="2" stroke-linecap="round" stroke-dasharray="${length}" stroke-dashoffset="0"/>`,
  ];
  MILESTONES.forEach(([year, message], index) => {
    const y = first + index * step;
    const delay = 0.35 + index * 0.42;
    const hash = shortHash(`${year}:${message}`);
    const match = message.match(/^([a-z]+\([^)]+\):)\s*(.*)$/);
    const token = match ? match[1] : message;
    const rest = match ? match[2] : "";
    parts.push(square(graphX - 5, y - 5, 10, index === 0 ? theme.accent : theme.ramp[3], `class="sq row" style="animation-delay:${delay}s"`));
    parts.push(`<text class="mono row" x="48" y="${y}" fill="${theme.accent}" font-size="12" dominant-baseline="central" style="animation-delay:${delay}s">${hash}</text>`);
    parts.push(`<text class="mono row" x="112" y="${y}" fill="${theme.muted}" font-size="12" dominant-baseline="central" style="animation-delay:${delay}s">${esc(year)}</text>`);
    parts.push(`<text class="mono row" x="158" y="${y}" fill="${theme.text}" font-size="12" dominant-baseline="central" style="animation-delay:${delay}s"><tspan fill="${index === 0 ? theme.accent : theme.ramp[4]}">${esc(token)}</tspan> ${esc(rest)}</text>`);
  });
  const extra = `
.row { opacity: 1; animation: rowIn ${CYCLE}s ease-in-out infinite both; }
.branch { animation: draw ${CYCLE}s ease-in-out infinite; }
@keyframes rowIn {
  0%, 8% { opacity: 0; transform: translateX(-8px); }
  18%, 78% { opacity: 1; transform: none; }
  90%, 100% { opacity: 0; transform: translateX(6px); }
}
@keyframes draw {
  0% { stroke-dashoffset: ${length}; }
  32%, 78% { stroke-dashoffset: 0; }
  94%, 100% { stroke-dashoffset: ${length}; }
}`;
  const summary = MILESTONES.map(([year, message]) => `${year} ${message}`).join("; ");
  return shell(theme, width, height, `git log — ${summary}`, parts.join("\n"), extra);
}

function buildStack(theme) {
  const width = 850;
  const height = 230;
  const cols = 4;
  const tileW = 196;
  const tileH = 36;
  const gapX = 10;
  const gapY = 8;
  const originX = (width - (cols * tileW + (cols - 1) * gapX)) / 2;
  const originY = 50;
  const parts = [label(theme, 22, 30, "STACK"), kickerRight(theme, width - 28, 30, "16 tools")];
  STACK.forEach((name, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = originX + col * (tileW + gapX);
    const y = originY + row * (tileH + gapY);
    const delay = index * 0.12;
    const pip = theme.ramp[(index % 4) + 1];
    parts.push(`<g class="pop" style="animation-delay:${delay}s">
${square(x + 10, y + 9, 18, pip)}
<text class="sans" x="${n(x + 38)}" y="${n(y + tileH / 2)}" fill="${theme.text}" font-size="14" font-weight="600" dominant-baseline="central">${esc(name)}</text>
<rect x="${n(x)}" y="${n(y)}" width="${tileW}" height="${tileH}" rx="8" fill="none" stroke="${theme.border}"/>
</g>`);
  });
  const extra = `
.pop { opacity: 1; transform-box: fill-box; transform-origin: center; animation: pop ${CYCLE}s ease-in-out infinite both; }
@keyframes pop {
  0%, 4% { opacity: 0; transform: scale(0.82); }
  14%, 78% { opacity: 1; transform: none; }
  90%, 100% { opacity: 0; transform: scale(0.9); }
}`;
  return shell(theme, width, height, `Tech stack — ${STACK.join(", ")}`, parts.join("\n"), extra);
}

function towerUnits(value, max) {
  if (value <= 0) return 0;
  const curved = Math.log(value + 1) / Math.log(max + 1);
  return Math.max(2, Math.min(5, Math.round(2 + curved * 3)));
}

function buildStats(theme, data) {
  const width = 850;
  const height = 210;
  const metrics = [
    ["Commits", data.commits],
    ["PRs", data.pullRequests],
    ["Issues", data.issues],
    ["Stars", data.stars],
    ["Repos", data.publicRepos],
  ];
  const max = Math.max(...metrics.map(([, value]) => value), 1);
  const parts = [label(theme, 22, 28, "STATS"), kickerRight(theme, width - 28, 28, "live · public")];
  const colW = width / metrics.length;
  const bottom = 154;
  const cell = 12;
  const pitch = 14;
  metrics.forEach(([name, value], index) => {
    const cx = colW * index + colW / 2;
    const units = towerUnits(value, max);
    const delayBase = index * 0.16;
    if (units === 0) {
      parts.push(square(cx - cell / 2, bottom - cell, cell, theme.ramp[0], `stroke="${theme.border}" stroke-width="1"`));
    }
    for (let step = 0; step < units; step += 1) {
      const level = step >= units - 1 ? 4 : step >= units - 2 ? 3 : step >= 1 ? 2 : 1;
      const y = bottom - (step + 1) * pitch;
      parts.push(square(
        cx - cell / 2,
        y,
        cell,
        theme.ramp[level],
        `style="animation-delay:${delayBase + (units - step) * 0.08}s"`,
      ));
    }
    parts.push(`<text class="sans pop" x="${n(cx)}" y="54" fill="${theme.text}" font-size="26" font-weight="700" text-anchor="middle" style="animation-delay:${delayBase}s">${fmt(value)}</text>`);
    parts.push(`<text class="mono" x="${n(cx)}" y="180" fill="${theme.muted}" font-size="12" letter-spacing="0.12em" text-anchor="middle">${esc(name.toUpperCase())}</text>`);
  });
  const extra = `
${REVEAL}
.pop { opacity: 1; animation: fade ${CYCLE}s ease-in-out infinite both; }
@keyframes fade {
  0%, 18% { opacity: 0; }
  30%, 78% { opacity: 1; }
  90%, 100% { opacity: 0; }
}`;
  return shell(
    theme,
    width,
    height,
    `GitHub stats for ${USER}: ${metrics.map(([name, value]) => `${value} ${name}`).join(", ")}`,
    parts.join("\n"),
    extra,
  );
}

function buildLanguages(theme, languages) {
  const width = 850;
  const height = 190;
  const cell = 13;
  const pitch = 16;
  const originX = 22;
  const originY = 50;
  const parts = [label(theme, 22, 28, "LANGUAGES"), kickerRight(theme, width - 28, 28, "1 square = 1%")];
  const cells = [];
  languages.forEach((language, languageIndex) => {
    for (let i = 0; i < language.squares; i += 1) cells.push(languageIndex);
  });
  while (cells.length < 100) cells.push(-1);
  cells.slice(0, 100).forEach((languageIndex, index) => {
    const x = originX + (index % 20) * pitch;
    const y = originY + Math.floor(index / 20) * pitch;
    const fill = languageIndex < 0 ? theme.ramp[0] : theme.langs[languageIndex % theme.langs.length];
    parts.push(square(x, y, cell, fill, `style="animation-delay:${index * 0.025}s"`));
  });
  languages.forEach((language, index) => {
    const y = originY + 8 + index * 18;
    const swatch = theme.langs[index % theme.langs.length];
    parts.push(square(392, y - 9, 11, swatch));
    parts.push(`<text class="sans" x="412" y="${n(y)}" fill="${theme.text}" font-size="13" font-weight="600" dominant-baseline="central">${esc(language.name)}</text>`);
    parts.push(`<text class="mono" x="${width - 28}" y="${n(y)}" fill="${theme.muted}" font-size="13" text-anchor="end" dominant-baseline="central">${language.percent.toFixed(1)}%</text>`);
  });
  const extra = REVEAL;
  const summary = languages.map((language) => `${language.name} ${language.percent}%`).join(", ");
  return shell(theme, width, height, `Languages — ${summary}`, parts.join("\n"), extra);
}

function buildStreak(theme, data) {
  const width = 850;
  const height = 208;
  const weeks = data.contributions.weeks;
  const cols = Math.max(weeks.length, 1);
  const cell = 10;
  const gap = 2;
  const pitch = cell + gap;
  const gridW = cols * pitch - gap;
  const originX = 36;
  const originY = 52;
  const parts = [
    label(theme, 22, 26, "STREAK"),
    kickerRight(theme, width - 28, 26, data.contributions.range || "last year"),
  ];
  const weekday = ["S", "M", "T", "W", "T", "F", "S"];
  weekday.forEach((day, row) => {
    if (row % 2) return;
    parts.push(`<text class="mono" x="22" y="${n(originY + row * pitch + cell / 2)}" fill="${theme.muted}" font-size="9" text-anchor="end" dominant-baseline="central">${day}</text>`);
  });
  const hot = new Set(data.contributions.longestDays || []);
  let lastMonth = -1;
  weeks.forEach((week, column) => {
    const first = week.find(Boolean);
    if (first) {
      const month = Number(first.date.slice(5, 7)) - 1;
      if (month !== lastMonth) {
        const labelX = originX + column * pitch;
        if (labelX < originX + gridW - 4) {
          const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
          parts.push(`<text class="mono" x="${n(labelX)}" y="42" fill="${theme.muted}" font-size="10">${names[month]}</text>`);
        }
        lastMonth = month;
      }
    }
    parts.push(`<g class="week" style="animation-delay:${column * 0.03}s">`);
    week.forEach((day, row) => {
      if (!day) return;
      const x = originX + column * pitch;
      const y = originY + row * pitch;
      const glow = hot.has(day.date);
      parts.push(square(
        x,
        y,
        cell,
        theme.ramp[day.level] || theme.ramp[0],
        glow ? `class="sq hot" stroke="${theme.accent}" stroke-width="1.15"` : "",
      ));
    });
    parts.push("</g>");
  });

  const calls = [
    ["Total", fmt(data.contributions.total), "contributions"],
    ["Current", String(data.contributions.currentStreak), data.contributions.currentStreak === 1 ? "day" : "days"],
    ["Longest", String(data.contributions.longestStreak), data.contributions.longestStreak === 1 ? "day" : "days"],
  ];
  calls.forEach(([name, value, unit], index) => {
    const x = 36 + index * 200;
    parts.push(`<text class="mono" x="${x}" y="168" fill="${theme.muted}" font-size="11" letter-spacing="0.12em">${esc(name.toUpperCase())}</text>`);
    parts.push(`<text class="sans" x="${x}" y="192" fill="${index === 2 ? theme.accent : theme.text}" font-size="20" font-weight="700">${esc(value)} <tspan fill="${theme.muted}" font-size="12" font-weight="500">${esc(unit)}</tspan></text>`);
  });
  const legendX = width - 168;
  parts.push(`<text class="mono" x="${legendX}" y="186" fill="${theme.muted}" font-size="11" dominant-baseline="central">Less</text>`);
  for (let level = 0; level < 5; level += 1) {
    parts.push(square(legendX + 36 + level * 16, 180, 11, theme.ramp[level]));
  }
  parts.push(`<text class="mono" x="${legendX + 120}" y="186" fill="${theme.muted}" font-size="11" dominant-baseline="central">More</text>`);

  const extra = `
.week { opacity: 1; animation: weekIn ${CYCLE}s linear infinite both; }
.hot { animation: glow 2.2s ease-in-out infinite; }
@keyframes weekIn {
  0%, 6% { opacity: 0; }
  18%, 80% { opacity: 1; }
  92%, 100% { opacity: 0; }
}
@keyframes glow { 0%, 100% { stroke-opacity: 0.35; } 50% { stroke-opacity: 1; } }`;
  const { total, currentStreak, longestStreak } = data.contributions;
  return shell(
    theme,
    width,
    height,
    `${total} contributions. Current streak ${currentStreak} days. Longest streak ${longestStreak} days.`,
    parts.join("\n"),
    extra,
  );
}

function buildProject(theme, project) {
  const width = 415;
  const height = 156;
  const parts = [];
  for (let i = 0; i < 10; i += 1) {
    const level = 1 + (i % 4);
    parts.push(square(16 + i * 12, 16, 8, theme.ramp[level], `style="animation-delay:${i * 0.08}s"`));
  }
  parts.push(`<text class="mono" x="${width - 16}" y="24" fill="${theme.accent}" font-size="12" text-anchor="end" font-weight="700">${project.index}</text>`);
  parts.push(`<text class="sans" x="16" y="62" fill="${theme.text}" font-size="16" font-weight="700">${esc(project.repo)}</text>`);
  parts.push(`<text class="sans" x="16" y="88" fill="${theme.muted}" font-size="13">${esc(project.blurb)}</text>`);
  parts.push(square(16, 112, 12, theme.accent));
  parts.push(`<text class="mono" x="36" y="122" fill="${theme.text}" font-size="12" dominant-baseline="central">${esc(project.stack)}</text>`);
  return shell(
    theme,
    width,
    height,
    `${project.repo} — ${project.stack} — ${project.blurb}`,
    parts.join("\n"),
    REVEAL,
  );
}

function buildFooter(theme) {
  const width = 850;
  const height = 112;
  const command = "$ git push origin main";
  const chars = [...command].map((char, index) => {
    return `<text class="mono key" x="${22 + index * 7.25}" y="32" fill="${index === 0 ? theme.accent : theme.text}" font-size="13" style="animation-delay:${index * 0.035}s">${esc(char === " " ? "\u00a0" : char)}</text>`;
  }).join("");
  const squares = [];
  const count = 36;
  const size = 12;
  const pitch = 15;
  const barX = 22;
  for (let i = 0; i < count; i += 1) {
    const level = i > count - 4 ? 4 : i > count * 0.7 ? 3 : 2;
    squares.push(square(barX + i * pitch, 48, size, theme.ramp[level], `class="sq bar" style="animation-delay:${0.7 + i * 0.045}s"`));
  }
  const status = `<text class="sans status" x="22" y="90" fill="${theme.text}" font-size="13" font-weight="600">${esc("Everything up-to-date ✓ · Open to QA Automation / Software Engineering roles in Germany")}</text>`;
  const extra = `
.key { opacity: 1; animation: type ${CYCLE}s linear infinite both; }
.bar { opacity: 1; animation: fill ${CYCLE}s linear infinite both; }
.status { opacity: 1; animation: arrive ${CYCLE}s linear infinite both; }
@keyframes type { 0%, 4% { opacity: 0; } 10%, 82% { opacity: 1; } 92%, 100% { opacity: 0; } }
@keyframes fill {
  0%, 12% { opacity: 0.16; transform: scale(0.7); }
  24%, 80% { opacity: 1; transform: none; }
  92%, 100% { opacity: 0.16; transform: scale(0.7); }
}
@keyframes arrive { 0%, 46% { opacity: 0; } 56%, 82% { opacity: 1; } 92%, 100% { opacity: 0; } }`;
  return shell(
    theme,
    width,
    height,
    "git push origin main — Everything up-to-date. Open to QA Automation and Software Engineering roles in Germany.",
    chars + squares.join("") + status,
    extra,
  );
}

function buildButton(theme, button) {
  const width = 176;
  const height = 48;
  const body = `
${square(14, 15, 18, theme.accent, `class="sq pip"`)}
<text class="sans" x="42" y="25" fill="${theme.text}" font-size="14" font-weight="650" dominant-baseline="central">${esc(button.label)}</text>
<text class="mono" x="${width - 14}" y="25" fill="${theme.muted}" font-size="14" text-anchor="end" dominant-baseline="central">↗</text>`;
  const extra = `
.pip { animation: pip 2.6s ease-in-out infinite; }
@keyframes pip { 0%, 100% { transform: scale(1); } 50% { transform: scale(0.84); } }`;
  return shell(theme, width, height, button.label, body, extra);
}

function largestRemainder(entries) {
  const ranked = entries
    .filter((entry) => entry.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  const total = ranked.reduce((sum, entry) => sum + entry.bytes, 0) || 1;
  const rows = ranked.map((entry) => {
    const percent = (entry.bytes / total) * 100;
    return { name: entry.name, percent, squares: Math.floor(percent), fraction: percent % 1 };
  });
  let used = rows.reduce((sum, row) => sum + row.squares, 0);
  [...rows].sort((a, b) => b.fraction - a.fraction || a.name.localeCompare(b.name)).forEach((row) => {
    if (used >= 100) return;
    row.squares += 1;
    used += 1;
  });
  return rows
    .filter((row) => row.squares > 0)
    .map((row) => ({
      name: row.name,
      percent: Math.round(row.percent * 10) / 10,
      squares: row.squares,
    }));
}

function streaksFromDays(days) {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  let longest = 0;
  let run = 0;
  let runStart = "";
  let longestStart = "";
  let longestEnd = "";
  sorted.forEach((day) => {
    if (day.count > 0) {
      if (run === 0) runStart = day.date;
      run += 1;
      if (run >= longest) {
        longest = run;
        longestStart = runStart;
        longestEnd = day.date;
      }
    } else {
      run = 0;
    }
  });
  let index = sorted.length - 1;
  if (index >= 0 && sorted[index].count === 0) index -= 1;
  let current = 0;
  let currentEnd = "";
  let currentStart = "";
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    if (sorted[cursor].count > 0) {
      current += 1;
      if (!currentEnd) currentEnd = sorted[cursor].date;
      currentStart = sorted[cursor].date;
    } else break;
  }
  const longestDays = [];
  if (longestStart && longestEnd) {
    sorted.forEach((day) => {
      if (day.date >= longestStart && day.date <= longestEnd && day.count > 0) longestDays.push(day.date);
    });
  }
  const weeks = [];
  let bucket = null;
  sorted.forEach((day) => {
    const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
    if (!bucket || weekday === 0) {
      bucket = Array(7).fill(null);
      weeks.push(bucket);
    }
    bucket[weekday] = day;
  });
  const range = sorted.length
    ? `${monthYear(sorted[0].date)} – ${monthYear(sorted[sorted.length - 1].date)}`
    : "";
  return {
    total: sorted.reduce((sum, day) => sum + day.count, 0),
    currentStreak: current,
    longestStreak: longest,
    longestStart,
    longestEnd,
    currentStart,
    currentEnd,
    longestDays,
    weeks,
    range,
    days: sorted,
  };
}

function monthYear(iso) {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
}

function levelsFromCounts(days) {
  const positive = days.map((day) => day.count).filter((count) => count > 0).sort((a, b) => a - b);
  const quantile = (ratio) => {
    if (!positive.length) return 0;
    const index = Math.min(positive.length - 1, Math.floor(ratio * (positive.length - 1)));
    return positive[index];
  };
  const q1 = quantile(0.25);
  const q2 = quantile(0.5);
  const q3 = quantile(0.75);
  return days.map((day) => {
    let level = 0;
    if (day.count > 0) level = 1;
    if (day.count > q1) level = 2;
    if (day.count > q2) level = 3;
    if (day.count > q3) level = 4;
    return { ...day, level };
  });
}

async function fetchJson(url, token, headers = {}) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "xscofild-profile",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`${response.status} ${url} ${detail.slice(0, 180)}`);
  }
  return response.json();
}

async function fetchContributions(token) {
  if (token) {
    try {
      const response = await fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "User-Agent": "xscofild-profile",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: `query($login:String!){
            user(login:$login){
              contributionsCollection {
                contributionCalendar {
                  totalContributions
                  weeks { contributionDays { date contributionCount } }
                }
              }
            }
          }`,
          variables: { login: USER },
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (response.ok) {
        const body = await response.json();
        const weeks = body?.data?.user?.contributionsCollection?.contributionCalendar?.weeks;
        if (Array.isArray(weeks) && weeks.length) {
          const days = weeks.flatMap((week) => week.contributionDays.map((day) => ({
            date: day.date,
            count: day.contributionCount,
          })));
          return levelsFromCounts(days);
        }
      }
    } catch (error) {
      console.warn("GraphQL contributions unavailable:", error.message);
    }
  }
  const response = await fetch(`https://github.com/users/${USER}/contributions`, {
    headers: { "User-Agent": "xscofild-profile" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`contributions page ${response.status}`);
  const html = await response.text();
  const tips = new Map();
  for (const match of html.matchAll(/for="(contribution-day-component-\d+-\d+)"[^>]*>([^<]+)/g)) {
    const text = match[2].trim();
    const count = /^(\d+)\s+contribution/.exec(text);
    tips.set(match[1], count ? Number(count[1]) : 0);
  }
  const days = [];
  for (const match of html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})" id="(contribution-day-component-\d+-\d+)" data-level="(\d)"/g)) {
    days.push({
      date: match[1],
      count: tips.get(match[2]) ?? 0,
      level: Number(match[3]),
    });
  }
  if (!days.length) throw new Error("contribution calendar was empty");
  return days;
}

async function fetchLive(token) {
  const user = await fetchJson(`https://api.github.com/users/${USER}`, token);
  const repos = [];
  for (let page = 1; page <= 5; page += 1) {
    const batch = await fetchJson(
      `https://api.github.com/users/${USER}/repos?per_page=100&type=owner&page=${page}`,
      token,
    );
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  const owned = repos.filter((repo) => repo.owner?.login === USER && !repo.fork);
  const languages = new Map();
  for (const repo of owned) {
    try {
      const bytes = await fetchJson(repo.languages_url, token);
      Object.entries(bytes).forEach(([name, size]) => {
        languages.set(name, (languages.get(name) || 0) + size);
      });
    } catch (error) {
      console.warn(`languages ${repo.name}: ${error.message}`);
    }
  }
  const [pulls, issues, commits] = await Promise.all([
    fetchJson(`https://api.github.com/search/issues?q=${encodeURIComponent(`author:${USER} type:pr`)}&per_page=1`, token),
    fetchJson(`https://api.github.com/search/issues?q=${encodeURIComponent(`author:${USER} type:issue`)}&per_page=1`, token),
    fetchJson(`https://api.github.com/search/commits?q=${encodeURIComponent(`author:${USER}`)}&per_page=1`, token).catch(() => null),
  ]);
  const days = await fetchContributions(token);
  return {
    commits: commits?.total_count ?? null,
    pullRequests: pulls.total_count,
    issues: issues.total_count,
    stars: repos.filter((repo) => repo.owner?.login === USER).reduce((sum, repo) => sum + (repo.stargazers_count || 0), 0),
    publicRepos: user.public_repos,
    languages: largestRemainder([...languages.entries()].map(([name, bytes]) => ({ name, bytes }))),
    days,
  };
}

async function loadCache() {
  try {
    return JSON.parse(await readFile(join(ROOT, "scripts", "github-data.json"), "utf8"));
  } catch {
    return null;
  }
}

function materialize(raw) {
  const contributions = streaksFromDays(raw.days || []);
  if (!contributions.days.length && raw.contributions) return raw;
  return {
    commits: raw.commits ?? contributions.total,
    pullRequests: raw.pullRequests,
    issues: raw.issues,
    stars: raw.stars,
    publicRepos: raw.publicRepos,
    languages: raw.languages,
    contributions,
  };
}

async function resolveData() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
  const cache = await loadCache();
  try {
    const live = await fetchLive(token);
    const merged = {
      commits: live.commits ?? cache?.commits ?? FALLBACK.commits,
      pullRequests: live.pullRequests ?? cache?.pullRequests ?? FALLBACK.pullRequests,
      issues: live.issues ?? cache?.issues ?? FALLBACK.issues,
      stars: live.stars ?? cache?.stars ?? FALLBACK.stars,
      publicRepos: live.publicRepos ?? cache?.publicRepos ?? FALLBACK.publicRepos,
      languages: live.languages?.length ? live.languages : (cache?.languages || FALLBACK.languages),
      days: live.days,
    };
    console.log("fetched live GitHub data");
    return { data: materialize(merged), persist: publicPayload(merged) };
  } catch (error) {
    console.warn("live fetch failed:", error.message);
    if (cache?.days?.length || cache?.contributions?.days?.length) {
      console.log("using cached scripts/github-data.json");
      const days = cache.days || cache.contributions.days;
      return {
        data: materialize({ ...cache, days }),
        persist: null,
      };
    }
    console.log("using built-in fallback totals");
    const empty = materialize({
      ...FALLBACK,
      days: [],
    });
    empty.contributions.total = 0;
    return { data: empty, persist: null };
  }
}

function publicPayload(merged) {
  return {
    commits: merged.commits,
    pullRequests: merged.pullRequests,
    issues: merged.issues,
    stars: merged.stars,
    publicRepos: merged.publicRepos,
    languages: merged.languages,
    days: [...merged.days].sort((a, b) => a.date.localeCompare(b.date)).map((day) => ({
      date: day.date,
      count: day.count,
      level: day.level,
    })),
  };
}

async function main() {
  const portrait = await loadPortrait();
  const { data, persist } = await resolveData();
  await mkdir(ASSETS, { recursive: true });
  const files = [];
  for (const theme of Object.values(THEMES)) {
    const cards = [
      ["header", buildHeader(theme, portrait)],
      ["about", buildAbout(theme)],
      ["stack", buildStack(theme)],
      ["stats", buildStats(theme, data)],
      ["languages", buildLanguages(theme, data.languages)],
      ["streak", buildStreak(theme, data)],
      ...PROJECTS.map((project) => [project.file, buildProject(theme, project)]),
      ["footer", buildFooter(theme)],
      ...BUTTONS.map((button) => [button.file, buildButton(theme, button)]),
    ];
    for (const [name, svg] of cards) {
      const path = join(ASSETS, `${name}-${theme.id}.svg`);
      await writeFile(path, svg);
      files.push(path);
    }
  }
  if (persist) {
    await writeFile(join(ROOT, "scripts", "github-data.json"), `${JSON.stringify(persist, null, 2)}\n`);
  }
  const { contributions } = data;
  console.log(JSON.stringify({
    commits: data.commits,
    pullRequests: data.pullRequests,
    issues: data.issues,
    stars: data.stars,
    publicRepos: data.publicRepos,
    languages: data.languages,
    total: contributions.total,
    currentStreak: contributions.currentStreak,
    longestStreak: contributions.longestStreak,
    weeks: contributions.weeks.length,
    files: files.length,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
