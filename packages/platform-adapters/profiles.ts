import type { Account, Evidence } from "../shared-types";
import { adapter } from "./index";
import { clock } from "../reminder-engine";

export function profileLink(a: Pick<Account, "platform" | "handle" | "url">) {
  const h = encodeURIComponent(a.handle);
  const paths: Record<string, string> = {
    github: "/" + h + "/",
    leetcode: "/u/" + h + "/",
    codeforces: "/profile/" + h,
    codechef: "/users/" + h,
    hackerrank: "/profile/" + h,
    gfg: "/profile/" + h,
    tuf: "/profile/" + h,
    monkeytype: "/profile/" + h,
    codewars: "/users/" + h,
  };
  return a.handle === "Local" || !Object.hasOwn(paths, a.platform)
    ? a.url
    : a.url + paths[a.platform];
}

async function read(url: string, request: typeof fetch) {
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await request(url, {
      headers: { "User-Agent": "The-Remainder", Accept: "application/json" },
      signal: controller.signal,
      redirect: "error",
    }).catch(() => {
      throw Error("Offline or unreachable");
    });
    if (res.status === 429 || res.status === 403) throw Error("Rate limited");
    if (res.status === 404) throw Error("Profile or repository not found");
    if (!res.ok) throw Error("API unavailable");
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}
export function repoValid(repo: string) {
  return (
    /^[a-z0-9-]{1,39}\/[a-z0-9_.-]{1,100}$/i.test(repo) &&
    !repo.endsWith("/.") &&
    !repo.endsWith("/..")
  );
}
export async function leetHub(
  handle: string,
  repo: string,
  request: typeof fetch = fetch,
): Promise<Evidence[]> {
  if (!repoValid(repo)) throw Error("Enter a GitHub repository as owner/name");
  const root = "https://api.github.com/repos/" + repo + "/commits";
  const rows = await read(root + "?per_page=100", request);
  if (!Array.isArray(rows)) throw Error("API unavailable");
  const matches: Evidence[] = [];
  for (const [i, row] of rows.entries()) {
    const msg = row.commit?.message,
      at = Date.parse(row.commit?.committer?.date);
    if (
      !/^Time:\s*[^,]+,\s*(?:Space|Memory):\s*.+\s+-\s+LeetHub\s*$/i.test(
        msg,
      ) ||
      !Number.isFinite(at) ||
      !/^[0-9a-f]{40}$/.test(row.sha)
    )
      continue;
    if (row.author?.login?.toLowerCase() !== repo.split("/")[0].toLowerCase())
      continue;
    // A solution can be surrounded by a README and topic update. Neither is a submission.
    const neighbors = [rows[i + 1], rows[i - 1]].filter(
      (n) => n && Math.abs(Date.parse(n.commit.committer.date) - at) < 15000,
    );
    const related = neighbors
      .map(
        (n) =>
          n.commit.message.match(
            /^(?:Create readme\s*:\s*|Add )(\d+-[a-z0-9-]+)(?: to topics\.)?$/i,
          )?.[1],
      )
      .filter(Boolean);
    const slug =
      related.length === 2 && related[0] === related[1]
        ? related[0]
        : undefined;
    matches.push({
      platform: "leetcode",
      handle,
      id: "hub." + row.sha,
      at,
      problem: slug ?? row.sha,
      title: slug ? slug.replace(/-/g, " ") : "LeetHub solution",
      accepted: true,
      type: "LeetHub",
      source: "api",
      confidence: "indirect",
    });
  }
  return matches;
}

export async function readAccount(
  a: Account,
  zone: string,
  key?: string,
  request: typeof fetch = fetch,
  now = Date.now(),
): Promise<{ events: Evidence[]; info: Partial<Account> }> {
  if (a.platform === "leetcode" && a.rule === "LeetHub") {
    return {
      events: await leetHub(a.handle, a.repository ?? "", request),
      info: {},
    };
  }
  if (a.platform === "monkeytype" && !key) {
    if (!adapter("monkeytype").validate(a.handle))
      throw Error("Invalid username");
    const { data } = await read(
      "https://api.monkeytype.com/users/" +
        encodeURIComponent(a.handle) +
        "/profile",
      request,
    );
    const tests = data?.typingStats?.completedTests;
    if (
      !Number.isSafeInteger(tests) ||
      tests < 0 ||
      data.name?.toLowerCase() !== a.handle.toLowerCase()
    )
      throw Error("API unavailable");
    const day = clock(now, zone).day;
    const baseline =
      a.profileStats?.day === day
        ? Math.min(a.profileStats.baseline, tests)
        : tests;
    const events: Evidence[] = [];
    if (!a.wpm && !a.accuracy && !a.seconds) {
      for (let i = Math.max(baseline + 1, tests - 499); i <= tests; i++) {
        const id = "profile." + day + "." + i;
        events.push({
          platform: a.platform,
          handle: a.handle,
          id,
          problem: id,
          title: "Test detected from public count",
          at: now,
          accepted: true,
          type: "counter",
          source: "api",
          confidence: "indirect",
        });
      }
    }
    return {
      events,
      info: { profileStats: { baseline, day, tests }, publicOnly: true },
    };
  }
  return {
    events: await adapter(a.platform, request).recent(a.handle, key),
    info: { publicOnly: false },
  };
}
