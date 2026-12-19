import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function loadData(root) {
  const file = join(root, 'profile', 'data', 'github.json');
  if (existsSync(file)) {
    const data = JSON.parse(await readFile(file, 'utf8'));
    data.sample = false;
    return data;
  }
  return sampleData();
}

function sampleData() {
  const days = [];
  const start = new Date('2025-12-21T00:00:00Z');
  for (let i = 0; i < 364; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const wave = Math.max(0, Math.round(3 + 3 * Math.sin(i / 9) + ((i * 7) % 5) - 2));
    days.push({
      date: d.toISOString().slice(0, 10),
      count: i % 11 === 0 ? 0 : wave,
      weekday: d.getUTCDay(),
    });
  }
  return {
    sample: true,
    username: 'xscofild',
    followers: 0,
    totals: {
      commits: 120,
      pullRequests: 18,
      issues: 9,
      stars: 7,
      repos: 19,
      contributions: days.reduce((s, d) => s + d.count, 0),
    },
    languages: [
      { name: 'HTML', bytes: 42000, color: '#E34C26' },
      { name: 'Java', bytes: 28000, color: '#B07219' },
      { name: 'JavaScript', bytes: 16000, color: '#F1E05A' },
      { name: 'Python', bytes: 8000, color: '#3572A5' },
      { name: 'CSS', bytes: 6000, color: '#663399' },
    ],
    calendar: {
      totalContributions: days.reduce((s, d) => s + d.count, 0),
      days,
    },
  };
}

export function languagePercents(languages) {
  const total = languages.reduce((s, l) => s + l.bytes, 0) || 1;
  const raw = languages.map((l) => ({ ...l, exact: (l.bytes / total) * 100 }));
  const top = raw.slice(0, 6);
  const used = top.reduce((s, l) => s + l.exact, 0);
  if (raw.length > 6) {
    top.push({
      name: 'Other',
      bytes: raw.slice(6).reduce((s, l) => s + l.bytes, 0),
      color: null,
      exact: Math.max(0, 100 - used),
    });
  }
  const floors = top.map((l) => ({ ...l, pct: Math.floor(l.exact) }));
  let remain = 100 - floors.reduce((s, l) => s + l.pct, 0);
  const order = floors
    .map((l, i) => ({ i, frac: l.exact - Math.floor(l.exact) }))
    .sort((a, b) => b.frac - a.frac);
  for (const item of order) {
    if (remain <= 0) break;
    floors[item.i].pct += 1;
    remain--;
  }
  return floors.filter((l) => l.pct > 0);
}

export function streaks(days) {
  let current = [];
  let longest = [];
  let run = [];
  for (const day of days) {
    if (day.count > 0) {
      run.push(day);
      if (run.length > longest.length) longest = run.slice();
    } else {
      run = [];
    }
  }
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count > 0) current.unshift(days[i]);
    else if (current.length) break;
  }
  // If today has no contribution yet, keep the streak that ended yesterday.
  if (!current.length) {
    for (let i = days.length - 2; i >= 0; i--) {
      if (days[i].count > 0) current.unshift(days[i]);
      else break;
    }
  }
  return { current, longest };
}
