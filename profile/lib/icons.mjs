import * as simpleIcons from 'simple-icons';

const byTitle = new Map();
for (const icon of Object.values(simpleIcons)) {
  if (icon && icon.title && icon.path) byTitle.set(icon.title.toLowerCase(), icon);
}

const ALIASES = {
  'node.js': 'nodedotjs',
  'github actions': 'githubactions',
  'intellij idea': 'intellijidea',
  x: 'x',
  email: 'gmail',
  github: 'github',
};

function slugIcon(slug) {
  const key = `si${slug.charAt(0).toUpperCase()}${slug.slice(1)}`;
  if (simpleIcons[key]) return simpleIcons[key];
  return Object.values(simpleIcons).find((icon) => icon && icon.slug === slug) || null;
}

// Custom marks for tools that simple-icons no longer ships, drawn as compact SVG paths.
const CUSTOM = {
  Java: {
    viewBox: '0 0 24 24',
    body: `
      <path d="M9.2 3.2c1.6 1.5.4 2.6-.3 3.4 1.8-.6 3.3-2.1 2.4-4.2"/>
      <path d="M12.4 2.6c1.8 1.7.5 3-.3 3.9 2-.7 3.6-2.4 2.6-4.7"/>
      <path d="M7.4 10.2c2.8 1.1 7.6 1.1 10.2 0"/>
      <path d="M6.6 13.1c3.3 1.3 8.8 1.3 11.6 0"/>
      <path d="M8.1 16.2c2.4.9 6.4.9 8.6 0"/>
      <path d="M8.8 8.2c.2 3.6.4 6.8.2 9.4"/>
      <path d="M15.4 8.2c-.2 3.6-.4 6.8-.2 9.4"/>
      <path d="M7.2 19.4c2.8 1.4 7.2 1.4 10 0"/>
    `,
    stroke: true,
  },
  TestNG: {
    viewBox: '0 0 24 24',
    body: `
      <rect x="3.5" y="3.5" width="17" height="17" rx="3"/>
      <path d="M7.2 8.2h5.2M9.8 8.2v8"/>
      <path d="M13.4 16.2V8.2l4.2 8V8.2"/>
    `,
    stroke: true,
  },
  'REST Assured': {
    viewBox: '0 0 24 24',
    body: `
      <path d="M8.2 5.2 4.4 12l3.8 6.8"/>
      <path d="M15.8 5.2 19.6 12l-3.8 6.8"/>
      <path d="M13.2 6.4 10.6 17.6"/>
    `,
    stroke: true,
  },
  MySQL: {
    viewBox: '0 0 24 24',
    body: `
      <ellipse cx="12" cy="6.2" rx="7.2" ry="2.6"/>
      <path d="M4.8 6.2v11.2c0 1.5 3.2 2.6 7.2 2.6s7.2-1.1 7.2-2.6V6.2"/>
      <path d="M4.8 11.6c0 1.5 3.2 2.6 7.2 2.6s7.2-1.1 7.2-2.6"/>
    `,
    stroke: true,
  },
  LinkedIn: {
    viewBox: '0 0 24 24',
    body: `
      <rect x="3.4" y="3.4" width="17.2" height="17.2" rx="2.4"/>
      <path d="M8 10.4V17"/>
      <circle cx="8" cy="7.6" r="0.9" fill="currentColor" stroke="none"/>
      <path d="M11.4 17v-4.1c0-1.5.9-2.5 2.2-2.5 1.3 0 2.1.9 2.1 2.5V17"/>
    `,
    stroke: true,
  },
};

export function resolveIcon(name) {
  if (CUSTOM[name]) return { kind: 'custom', ...CUSTOM[name] };
  const alias = ALIASES[name.toLowerCase()];
  const icon = (alias && slugIcon(alias)) || byTitle.get(name.toLowerCase());
  if (!icon) return null;
  return { kind: 'simple', path: icon.path, hex: icon.hex, title: icon.title };
}

export function iconMarkup(name, { x, y, size, fill }) {
  const icon = resolveIcon(name);
  if (!icon) {
    return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="3" fill="${fill}"/>`;
  }
  if (icon.kind === 'simple') {
    const scale = size / 24;
    return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="${icon.path}" fill="${fill}"/></g>`;
  }
  const scale = size / 24;
  return `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="${fill}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" color="${fill}">${icon.body}</g>`;
}
