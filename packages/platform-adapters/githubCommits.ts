import { clock, midnight } from "../reminder-engine";
import type { Account, Evidence } from "../shared-types";

type Repo = {
  full_name: string;
  pushed_at?: string;
  default_branch?: string;
  private?: boolean;
};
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
  account: Pick<Account, "handle" | "commitScan">,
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
  const end = midnight(now, zone) - 1;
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
          "User-Agent": "Reminder",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
      });
      if (
        res.status === 409 &&
        /repository is empty/i.test((await res.json()).message)
      )
        return [];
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

  const repos = new Map<string, Repo>();
  for (let page = 1; page <= 10; page++) {
    const rows = await pageOf(
      `/users/${handle}/repos?type=owner&per_page=100&page=${page}&sort=updated`,
    );
    for (const repo of rows) {
      if (repo.private) continue;
      const [owner, name, extra] = String(repo.full_name).split("/");
      if (
        owner.toLowerCase() !== handle.toLowerCase() ||
        !name ||
        extra !== undefined ||
        !/^[a-zA-Z0-9_.-]+$/.test(name) ||
        /^\.+$/.test(name)
      )
        throw Error("Invalid repository");
      repos.set(repo.full_name.toLowerCase(), repo);
    }
    if (rows.length < 100) break;
  }

  const results = new Map<string, Evidence>();
  const prior =
    account.commitScan?.start === start ? account.commitScan.fingerprints : {};
  const fingerprints: Record<string, string> = { ...prior };
  let incomplete = false;
  scan: for (const [key, repo] of repos) {
    // SQLite already holds this day's evidence. Recheck new pushes and recent refs
    // while GitHub indexes them, without scanning every inactive repo each minute.
    const pushed = Date.parse(repo.pushed_at ?? "");
    const stamp = repo.pushed_at + ":" + repo.default_branch;
    const stable = Number.isFinite(pushed) && pushed < now - 300000;
    if (stable && prior[key] === stamp) continue;
    for (let page = 1; page <= 10; page++) {
      let rows;
      try {
        rows = await pageOf(
          `/repos/${repo.full_name}/commits?${query}&page=${page}`,
        );
      } catch (error) {
        if (!checkpoint || !(error instanceof RateLimit)) throw error;
        incomplete = true;
        break scan;
      }
      for (const row of rows) {
        const at = Date.parse(row.commit?.author?.date);
        if (!Number.isFinite(at) || at < start || at > end || at > now)
          continue;
        if (
          row.author?.login &&
          row.author.login.toLowerCase() !== handle.toLowerCase()
        )
          continue;
        if (!/^[a-f0-9]{40}$/i.test(row.sha)) throw Error("Invalid commit ID");
        if (results.has(row.sha)) continue;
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
          repository: repo.full_name,
          title: (
            repo.full_name +
            " · " +
            row.sha.slice(0, 7) +
            " · " +
            String(row.commit.message ?? "").split(/\r?\n/)[0]
          ).slice(0, 500),
        });
      }
      if (rows.length < 100) break;
    }
    if (stable) fingerprints[key] = stamp;
  }
  return {
    events: [...results.values()],
    info: {
      commitScan: { start, fingerprints, total: repos.size },
      ...(incomplete ? { error: "GitHub limit · partial scan saved" } : {}),
    },
  };
}
