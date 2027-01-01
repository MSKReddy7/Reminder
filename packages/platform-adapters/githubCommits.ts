import { clock, midnight } from "../reminder-engine";
import type { Account, Evidence } from "../shared-types";

class RateLimit extends Error {}

// Find the first instant of the local date, including 23- and 25-hour days.
function startOfDay(now: number, zone: string, day: string) {
  let low = now - 36 * 3600000,
    high = now;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (clock(mid, zone).day === day) high = mid;
    else low = mid;
  }
  return high;
}

export async function githubCommits(
  account: Pick<Account, "handle" | "target">,
  zone: string,
  token: string | undefined,
  request: typeof fetch,
  now: number,
  checkpoint = false,
) {
  const { handle } = account;
  if (!/^[a-zA-Z0-9-]{1,39}$/.test(handle))
    throw Error("Invalid GitHub username");
  const day = clock(now, zone).day;
  const start = startOfDay(now, zone, day);
  const end = midnight(now, zone);
  const query = [
    "author=" + encodeURIComponent(handle),
    "since=" + encodeURIComponent(new Date(start).toISOString()),
    "until=" + encodeURIComponent(new Date(end).toISOString()),
    "per_page=100",
  ].join("&");

  async function pageOf(path: string) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await request("https://api.github.com" + path, {
        signal: controller.signal,
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "Platform-Activity-Tracker",
          "X-GitHub-Api-Version": "2022-11-28",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
      });
      if (res.status === 409 || res.status === 404) return [];
      if (res.status === 401) throw Error("Check your GitHub token");
      if (
        res.status === 429 ||
        (res.status === 403 &&
          (res.headers.get("x-ratelimit-remaining") === "0" ||
            res.headers.has("retry-after")))
      )
        throw new RateLimit("GitHub rate limited");
      if (!res.ok) throw Error("GitHub API " + res.status);
      const rows = await res.json();
      if (!Array.isArray(rows)) throw Error("Invalid GitHub response");
      return rows;
    } finally {
      clearTimeout(timeout);
    }
  }

  const results = new Map<string, Evidence>();
  let checked = 0,
    total = 0,
    incomplete = false;
  const listing = token
    ? "/user/repos?affiliation=owner,collaborator,organization_member&visibility=all"
    : `/users/${handle}/repos?type=owner`;
  try {
    scan: for (let page = 1; page <= 100; page++) {
      const repos = await pageOf(
        `${listing}&sort=pushed&direction=desc&per_page=100&page=${page}`,
      );
      total += repos.length;
      for (const repo of repos) {
        checked++;
        const pushed = Date.parse(repo.pushed_at ?? "");
        if (!Number.isFinite(pushed) || pushed < start) continue;
        const name = String(repo.full_name);
        if (!/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(name) || /\/\.+$/.test(name))
          throw Error("Invalid repository");
        if (
          !token &&
          (repo.private ||
            !name.toLowerCase().startsWith(handle.toLowerCase() + "/"))
        )
          continue;
        const rows = await pageOf(`/repos/${name}/commits?${query}`);
        for (const row of rows) {
          if (row.author?.login?.toLowerCase() !== handle.toLowerCase())
            continue;
          const at = Date.parse(row.commit?.author?.date);
          if (!Number.isFinite(at) || at < start || at >= end || at > now)
            continue;
          if (!/^[a-f0-9]{40}$/i.test(row.sha))
            throw Error("Invalid commit ID");
          if (results.has(row.sha)) continue;
          const subject = String(row.commit.message ?? "").split(/\r?\n/)[0];
          results.set(row.sha, {
            id: "commit." + row.sha,
            platform: "github",
            handle,
            at,
            accepted: true,
            type: "Commit",
            source: "api",
            confidence: "direct",
            problem: row.sha,
            repository: name,
            title: `${name} · ${row.sha.slice(0, 7)} · ${subject}`.slice(
              0,
              500,
            ),
          });
          if (results.size >= account.target) break scan;
        }
      }
      if (repos.length < 100) break;
    }
  } catch (error) {
    if (!checkpoint || !(error instanceof RateLimit) || !results.size)
      throw error;
    incomplete = true;
  }
  return {
    events: [...results.values()],
    info: {
      commitScan: { start, checked, total },
      ...(incomplete ? { error: "GitHub limit · partial scan saved" } : {}),
    },
  };
}
