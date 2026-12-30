import type { Account, Evidence } from "../shared-types";
import { adapter, rules } from "./index";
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

async function read(url: string, request: typeof fetch, html = false) {
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await request(url, {
      headers: {
        "User-Agent": "The-Remainder",
        Accept: html ? "text/html" : "application/json",
      },
      signal: controller.signal,
      redirect: "error",
    }).catch(() => {
      throw Error("Offline or unreachable");
    });
    if (res.status === 429 || res.status === 403) throw Error("Rate limited");
    if (res.status === 404) throw Error("Profile or repository not found");
    if (!res.ok) throw Error("API unavailable");
    return html ? await res.text() : await res.json();
  } finally {
    clearTimeout(timeout);
  }
}
export function autoAccounts(accounts: Account[]) {
  return accounts.map((a) => {
    const rule = rules(a.platform)[0];
    if (
      rule === "Profile only" ||
      (rule === "Solved count" &&
        a.handle &&
        a.handle !== "Local" &&
        a.rule === "manual")
    ) {
      const { repository, ...account } = a;
      return { ...account, rule, checked: undefined, error: undefined };
    }
    return a;
  });
}
export function profileOnly(a: Pick<Account, "platform">) {
  return rules(a.platform)[0] === "Profile only";
}
export function canSync(a: Account) {
  return !profileOnly(a) && a.rule !== "manual";
}
async function gfgTotal(handle: string, request: typeof fetch) {
  if (!/^[a-z0-9_.-]{1,64}$/i.test(handle) || /^\.+$/.test(handle))
    throw Error("Invalid username");
  const html = await read(
    "https://www.geeksforgeeks.org/profile/" + encodeURIComponent(handle),
    request,
    true,
  );
  const text = html.replace(/\\"/g, '"');
  const match =
    /"username":"([^"]+)".{0,200}?"articleCount":\{[^{}]{0,6000}?"total_problems_solved":(\d+)[,}]/.exec(
      text,
    );
  if (
    !match ||
    match[1].toLowerCase() !== handle.toLowerCase() ||
    !Number.isSafeInteger(+match[2])
  )
    throw Error("Solved count unavailable");
  return +match[2];
}

export async function readAccount(
  a: Account,
  zone: string,
  key?: string,
  request: typeof fetch = fetch,
  now = Date.now(),
): Promise<{ events: Evidence[]; info: Partial<Account> }> {
  if (profileOnly(a)) throw Error("No direct activity feed");
  const gfg = a.platform === "gfg" && a.rule === "Solved count";
  if (gfg || (a.platform === "monkeytype" && !key)) {
    let tests: number;
    if (gfg) tests = await gfgTotal(a.handle, request);
    else {
      if (!adapter("monkeytype").validate(a.handle))
        throw Error("Invalid username");
      const { data } = await read(
        "https://api.monkeytype.com/users/" +
          encodeURIComponent(a.handle) +
          "/profile",
        request,
      );
      tests = data?.typingStats?.completedTests;
      if (
        !Number.isSafeInteger(tests) ||
        tests < 0 ||
        data.name?.toLowerCase() !== a.handle.toLowerCase()
      )
        throw Error("API unavailable");
    }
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
          title: gfg
            ? "New problem detected from solved count"
            : "Test detected from public count",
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
