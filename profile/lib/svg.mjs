import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import subsetFont from 'subset-font';

export const MONO = 'ProfileMono';

export function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function shortHash(text) {
  return createHash('sha1').update(String(text)).digest('hex').slice(0, 7);
}

export function contentHash(text) {
  return createHash('sha1').update(String(text)).digest('hex').slice(0, 10);
}

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

export function mix(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}

export function ramp(stops, n) {
  if (n <= 1) return [stops[0]];
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = t * (stops.length - 1);
    const i0 = Math.floor(x);
    const i1 = Math.min(stops.length - 1, i0 + 1);
    out.push(mix(stops[i0], stops[i1], x - i0));
  }
  return out;
}

export function makeTheme(mode, theme) {
  return {
    mode,
    card: theme.card,
    border: theme.border,
    text: theme.text,
    muted: theme.muted,
    empty: theme.squares[0],
    filled: theme.squares,
    shades: ramp(theme.squares, 7),
    accent: theme.squares[3],
    strong: theme.squares[4],
  };
}

export function wrap(text, maxChars) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function fmtNum(n) {
  return Number(n).toLocaleString('en-US');
}

export function fmtDay(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

let fontBytes;
async function loadFont(root) {
  if (!fontBytes) fontBytes = await readFile(join(root, 'profile', 'assets', 'JetBrainsMono-Regular.woff2'));
  return fontBytes;
}

export class Card {
  constructor({ w, h, theme, cycle, title }) {
    this.w = w;
    this.h = h;
    this.theme = theme;
    this.cycle = cycle;
    this.title = title;
    this.parts = [];
    this.cssRules = [];
    this.chars = new Set([' ']);
    this.bucket = 0;
  }

  add(markup) {
    this.parts.push(markup);
  }

  css(rule) {
    this.cssRules.push(rule);
  }

  track(text) {
    for (const ch of String(text)) this.chars.add(ch);
  }

  text(x, y, value, { size = 16, fill, anchor = 'start', weight = 500, cls = '', extra = '' } = {}) {
    this.track(value);
    const klass = cls ? ` class="${cls}"` : '';
    return `<text x="${x}" y="${y}" fill="${fill || this.theme.text}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}"${klass} ${extra}>${esc(value)}</text>`;
  }

  // Stagger is baked into keyframe buckets so every square shares one loop phase.
  ripple(delay01) {
    const bucket = Math.max(0, Math.min(15, Math.round(delay01 * 15)));
    return `r${bucket}`;
  }

  frame() {
    const t = this.theme;
    this.add(`<rect x="1" y="1" width="${this.w - 2}" height="${this.h - 2}" rx="22" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>`);
  }

  async render(root) {
    const chars = [...this.chars].join('') + 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789·→-+/.:()[]@_%#,';
    const font = await loadFont(root);
    const subset = await subsetFont(font, chars, { targetFormat: 'woff2' });
    const b64 = Buffer.from(subset).toString('base64');
    const cycle = this.cycle;
    const buckets = [];
    for (let i = 0; i < 16; i++) {
      const start = 2 + i * 0.7;
      buckets.push(`
        @keyframes r${i} {
          0%, ${start.toFixed(2)}% { opacity: 0; transform: translateY(7px) scale(.35); }
          ${(start + 5).toFixed(2)}% { opacity: 1; transform: none; }
          80% { opacity: 1; transform: none; }
          90% { opacity: 0; transform: translateY(-5px) scale(.45); }
          100% { opacity: 0; transform: translateY(7px) scale(.35); }
        }
        .r${i} { animation-name: r${i}; }
      `);
    }

    const css = `
      @font-face { font-family: '${MONO}'; src: url(data:font/woff2;base64,${b64}) format('woff2'); }
      text { font-family: '${MONO}', ui-monospace, monospace; }
      .sq { transform-box: fill-box; transform-origin: center; opacity: 1; }
      .hold, .namebit, .done { opacity: 1; }
      ${buckets.join('\n')}
      .rise { animation-duration: ${cycle}s; animation-timing-function: cubic-bezier(.2,.7,.2,1); animation-iteration-count: infinite; }
      @media (prefers-reduced-motion: reduce) {
        .rise, .r0, .r1, .r2, .r3, .r4, .r5, .r6, .r7, .r8, .r9, .r10, .r11, .r12, .r13, .r14, .r15 {
          animation: none !important; opacity: 1 !important; transform: none !important;
        }
      }
      ${this.cssRules.join('\n')}
    `;

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(this.title)}">
  <title>${esc(this.title)}</title>
  <defs><style><![CDATA[${css}]]></style></defs>
  ${this.parts.join('\n  ')}
</svg>
`;
  }
}
