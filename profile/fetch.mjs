// Reads public GitHub data for the configured user and writes profile/data/github.json.
// If GITHUB_TOKEN is missing, prints a clear message and exits 0 so local renders can
// fall back to labelled sample data.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(await readFile(join(root, 'profile', 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('GITHUB_TOKEN is missing. Skipping the GitHub fetch; render.mjs will use labelled sample data.');
  process.exit(0);
}

const endpoint = 'https://api.github.com/graphql';

async function graphql(query, variables = {}) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'xscofild-profile-cards',
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) {
    const detail = json.errors ? JSON.stringify(json.errors) : `${res.status} ${res.statusText}`;
    throw new Error(`GitHub GraphQL request failed: ${detail}`);
  }
  return json.data;
}

const profileQuery = `
  query Profile($login: String!) {
    user(login: $login) {
      login
      followers { totalCount }
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              weekday
            }
          }
        }
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        restrictedContributionsCount
      }
    }
  }
`;

const repoQuery = `
  query Repos($login: String!, $cursor: String) {
    user(login: $login) {
      repositories(
        first: 50
        after: $cursor
        ownerAffiliations: OWNER
        isFork: false
        privacy: PUBLIC
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          name
          stargazerCount
          languages(first: 12, orderBy: { field: SIZE, direction: DESC }) {
            edges { size node { name color } }
          }
          defaultBranchRef {
            target {
              ... on Commit { history { totalCount } }
            }
          }
        }
      }
    }
  }
`;

const searchQuery = `
  query Search($q: String!) {
    search(query: $q, type: ISSUE, first: 1) { issueCount }
  }
`;

const login = cfg.username;
const profile = await graphql(profileQuery, { login });
if (!profile.user) throw new Error(`GitHub user ${login} was not found.`);

const repos = [];
let cursor = null;
let repoCount = 0;
do {
  const page = await graphql(repoQuery, { login, cursor });
  const conn = page.user.repositories;
  repoCount = conn.totalCount;
  repos.push(...conn.nodes);
  cursor = conn.pageInfo.hasNextPage ? conn.pageInfo.endCursor : null;
} while (cursor);

const [prSearch, issueSearch] = await Promise.all([
  graphql(searchQuery, { q: `is:pr author:${login}` }),
  graphql(searchQuery, { q: `is:issue author:${login}` }),
]);

const languageMap = new Map();
let stars = 0;
let commits = 0;
for (const repo of repos) {
  stars += repo.stargazerCount || 0;
  commits += repo.defaultBranchRef?.target?.history?.totalCount || 0;
  for (const edge of repo.languages?.edges || []) {
    const name = edge.node.name;
    const prev = languageMap.get(name) || { name, bytes: 0, color: edge.node.color || null };
    prev.bytes += edge.size;
    if (!prev.color && edge.node.color) prev.color = edge.node.color;
    languageMap.set(name, prev);
  }
}

const calendar = profile.user.contributionsCollection.contributionCalendar;
const days = calendar.weeks.flatMap((week) => week.contributionDays);

const payload = {
  fetchedAt: new Date().toISOString(),
  sample: false,
  username: login,
  followers: profile.user.followers.totalCount,
  totals: {
    commits,
    pullRequests: prSearch.search.issueCount,
    issues: issueSearch.search.issueCount,
    stars,
    repos: repoCount,
    contributions: calendar.totalContributions,
    commitContributions: profile.user.contributionsCollection.totalCommitContributions,
    restrictedContributions: profile.user.contributionsCollection.restrictedContributionsCount,
  },
  languages: [...languageMap.values()].sort((a, b) => b.bytes - a.bytes),
  calendar: {
    totalContributions: calendar.totalContributions,
    days: days.map((d) => ({
      date: d.date,
      count: d.contributionCount,
      weekday: d.weekday,
    })),
  },
};

const outDir = join(root, 'profile', 'data');
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'github.json'), JSON.stringify(payload, null, 2));
console.log(
  `Saved public GitHub data for ${login}: ${payload.totals.contributions} contributions, ${payload.totals.repos} repos, ${payload.totals.stars} stars.`,
);
