import { calendar, calendarRule } from "./calendar";
import type { Account, Evidence } from "../shared-types";
import { adapter, rules } from "./index";
import { clock } from "../reminder-engine";
import { githubCommits } from "./githubCommits";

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
      headers: {
        "User-Agent": "Reminder",
        Accept: "application/json",
      },
      signal: controller.signal,
      redirect: "error",
    }).catch(() => {
      throw Error("Offline or unreachable");
    });
    if (res.status === 429 || res.status === 403) throw Error("Rate limited");
    if (res.status === 404) throw Error("Profile not found");
    if (!res.ok) throw Error("API unavailable");
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}
export function autoAccounts(accounts: Account[]) {
  return accounts.map((a) => {
    const rule = rules(a.platform)[0];
    if (a.platform === "github" && ["any", "PushEvent"].includes(a.rule))
      return { ...a, rule: "Commits", checked: undefined, attempted: undefined, error: undefined };
    if (rule === calendarRule && a.rule !== rule) {
      const { repository, profileStats, publicOnly, ...account } = a;
      return { ...account, rule, checked: undefined, error: undefined };
    }
    return a;
  });
}
export function canSync(a: Account) {
  return a.rule !== "manual";
}
export async function readAccount(
  a: Account,
  zone: string,
  key?: string,
  request: typeof fetch = fetch,
  now = Date.now(),
): Promise<{ events: Evidence[]; info: Partial<Account> }> {
  if (a.platform === "github" && a.rule === "Commits")
    return githubCommits(a, zone, key, request, now, true);
  if (rules(a.platform)[0] === calendarRule)
    return calendar(a, zone, request, now);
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
