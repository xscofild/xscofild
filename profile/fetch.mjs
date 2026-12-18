#!/usr/bin/env node
/**
 * Fetch public GitHub stats for the profile cards.
 * Uses GITHUB_TOKEN for GraphQL when it is set. Without a token, falls
 * back to public REST and the contributions page. If those fail too,
 * prints a notice and exits 0 so the workflow still succeeds.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const USER = "xscofild";
const OUT = join(ROOT, "data", "github.json");

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

async function getJson(url, extraHeaders = {}) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "xscofild-profile",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

function largestRemainder(entries) {
  const ranked = entries.filter((entry) => entry.bytes > 0).sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  const total = ranked.reduce((sum, entry) => sum + entry.bytes, 0) || 1;
  const rows = ranked.map((entry) => {
    const percent = (entry.bytes / total) * 100;
    return { name: entry.name, percent, squares: Math.floor(percent), fraction: percent % 1 };
  });
  let used = rows.reduce((sum, row) => sum + row.squares, 0);
  [...rows].sort((a, b) => b.fraction - a.fraction).forEach((row) => {
    if (used >= 100) return;
    row.squares += 1;
    used += 1;
  });
  return rows.filter((row) => row.squares > 0).map((row) => ({
    name: row.name,
    percent: Math.round(row.percent * 10) / 10,
    squares: row.squares,
  }));
}

function levelsFromCounts(days) {
  const positive = days.map((day) => day.count).filter((count) => count > 0).sort((a, b) => a - b);
  const quantile = (ratio) => positive[Math.min(positive.length - 1, Math.floor(ratio * (positive.length - 1)))] ?? 0;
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

function summarize(days) {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  let run = 0;
  let runStart = "";
  let longest = { days: 0, start: "", end: "" };
  sorted.forEach((day) => {
    if (day.count > 0) {
      if (run === 0) runStart = day.date;
      run += 1;
      if (run >= longest.days) longest = { days: run, start: runStart, end: day.date };
    } else {
      run = 0;
    }
  });
  let index = sorted.length - 1;
  if (index >= 0 && sorted[index].count === 0) index -= 1;
  let currentDays = 0;
  let currentEnd = "";
  let currentStart = "";
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    if (sorted[cursor].count > 0) {
      currentDays += 1;
      if (!currentEnd) currentEnd = sorted[cursor].date;
      currentStart = sorted[cursor].date;
    } else break;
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
  return {
    total: sorted.reduce((sum, day) => sum + day.count, 0),
    current: { days: currentDays, start: currentStart, end: currentEnd },
    longest,
    weeks,
  };
}

async function contributionsFromGraphql() {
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
              weeks { contributionDays { date contributionCount } }
            }
          }
        }
      }`,
      variables: { login: USER },
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`graphql ${response.status}`);
  const body = await response.json();
  const weeks = body?.data?.user?.contributionsCollection?.contributionCalendar?.weeks;
  if (!Array.isArray(weeks) || !weeks.length) throw new Error("graphql calendar empty");
  const days = weeks.flatMap((week) => week.contributionDays.map((day) => ({
    date: day.date,
    count: day.contributionCount,
  })));
  return levelsFromCounts(days);
}

async function contributionsFromHtml() {
  const response = await fetch(`https://github.com/users/${USER}/contributions`, {
    headers: { "User-Agent": "xscofild-profile" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`contributions page ${response.status}`);
  const html = await response.text();
  const tips = new Map();
  for (const match of html.matchAll(/for="(contribution-day-component-\d+-\d+)"[^>]*>([^<]+)/g)) {
    const count = /^(\d+)\s+contribution/.exec(match[2].trim());
    tips.set(match[1], count ? Number(count[1]) : 0);
  }
  const days = [];
  for (const match of html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})" id="(contribution-day-component-\d+-\d+)" data-level="(\d)"/g)) {
    days.push({ date: match[1], count: tips.get(match[2]) ?? 0, level: Number(match[3]) });
  }
  if (!days.length) throw new Error("contribution calendar was empty");
  return days;
}

async function main() {
  if (!token) console.log("No GITHUB_TOKEN set. Trying public GitHub endpoints.");
  try {
    const user = await getJson(`https://api.github.com/users/${USER}`);
    const repos = [];
    for (let page = 1; page <= 5; page += 1) {
      const batch = await getJson(`https://api.github.com/users/${USER}/repos?per_page=100&type=owner&page=${page}`);
      repos.push(...batch);
      if (batch.length < 100) break;
    }
    const owned = repos.filter((repo) => repo.owner?.login === USER && !repo.fork);
    const languageBytes = new Map();
    for (const repo of owned) {
      try {
        const bytes = await getJson(repo.languages_url);
        Object.entries(bytes).forEach(([name, size]) => languageBytes.set(name, (languageBytes.get(name) || 0) + size));
      } catch (error) {
        console.warn(`languages ${repo.name}: ${error.message}`);
      }
    }
    const [pulls, issues, commits] = await Promise.all([
      getJson(`https://api.github.com/search/issues?q=${encodeURIComponent(`author:${USER} type:pr`)}&per_page=1`),
      getJson(`https://api.github.com/search/issues?q=${encodeURIComponent(`author:${USER} type:issue`)}&per_page=1`),
      getJson(`https://api.github.com/search/commits?q=${encodeURIComponent(`author:${USER}`)}&per_page=1`).catch(() => null),
    ]);
    let days;
    if (token) {
      try {
        days = await contributionsFromGraphql();
      } catch (error) {
        console.warn(`GraphQL calendar failed (${error.message}). Using the public contributions page.`);
        days = await contributionsFromHtml();
      }
    } else {
      days = await contributionsFromHtml();
    }
    const payload = {
      source: token ? "token" : "public",
      commits: commits?.total_count ?? summarize(days).total,
      pullRequests: pulls.total_count,
      issues: issues.total_count,
      stars: repos.filter((repo) => repo.owner?.login === USER).reduce((sum, repo) => sum + (repo.stargazers_count || 0), 0),
      publicRepos: user.public_repos,
      followers: user.followers,
      languages: largestRemainder([...languageBytes.entries()].map(([name, bytes]) => ({ name, bytes }))),
      contributions: summarize(days),
    };
    await mkdir(dirname(OUT), { recursive: true });
    await writeFile(OUT, `${JSON.stringify(payload, null, 2)}\n`);
    console.log(`Wrote ${OUT} (${payload.contributions.total} contributions, ${payload.commits} commits).`);
  } catch (error) {
    console.log(`GitHub data was not fetched (${error.message}). Cards will use the last rendered numbers.`);
    process.exitCode = 0;
  }
}

main();
