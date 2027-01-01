import type { Evidence, Goal } from "../shared-types";
import { progress } from "../reminder-engine";
export const catalog: Record<string, [string, string, string]> = {
  leetcode: ["LeetCode", "leetcode.com", "#ffb432"],
  codechef: ["CodeChef", "www.codechef.com", "#d6a77e"],
  codeforces: ["Codeforces", "codeforces.com", "#61baff"],
  gfg: ["GeeksforGeeks", "www.geeksforgeeks.org", "#42cb83"],
  tuf: ["TakeUForward", "takeuforward.org", "#ff8070"],
  monkeytype: ["Monkeytype", "monkeytype.com", "#ffcc30"],
  hackerrank: ["HackerRank", "www.hackerrank.com", "#40dd96"],
  hackerearth: ["HackerEarth", "www.hackerearth.com", "#9da4ff"],
  atcoder: ["AtCoder", "atcoder.jp", "#95bee4"],
  codewars: ["Codewars", "www.codewars.com", "#ff7762"],
  exercism: ["Exercism", "exercism.org", "#c58dff"],
  spoj: ["SPOJ", "www.spoj.com", "#86c3ff"],
  cses: ["CSES", "cses.fi", "#ffe789"],
  github: ["GitHub", "github.com", "#ccbdff"],
  code360: ["Code360", "www.naukri.com/code360", "#ffa864"],
  interviewbit: ["InterviewBit", "www.interviewbit.com", "#48dde2"],
  euler: ["Project Euler", "projecteuler.net", "#dcc296"],
  custom: ["Custom", "", "#adc5df"],
};
export function rules(id: string) {
  switch (id) {
    case "gfg":
    case "leetcode":
    case "hackerrank":
    case "codechef":
    case "tuf":
      return ["Daily submissions"];
    case "codeforces":
      return ["accepted", "any", "unique"];
    case "github":
      return ["PushEvent", "PullRequestEvent", "IssuesEvent", "any"];
    case "codewars":
      return ["unique"];
    case "monkeytype":
      return ["tests"];
    default:
      return ["manual"];
  }
}
export interface Adapter {
  url: string;
  auth: "ApeKey" | "public" | "manual";
  minSeconds: number;
  validate: (handle: string) => boolean;
  recent: (handle: string, key?: string) => Promise<Evidence[]>;
  daily: typeof progress;
}
export class UnchangedEvents extends Error {}
const pending = new Map<string, Promise<Evidence[]>>(),
  next = new Map<string, number>();
export function adapter(
  platform: string,
  request: typeof fetch = fetch,
): Adapter {
  if (!Object.hasOwn(catalog, platform)) throw Error("Unknown platform");
  const auth =
    platform === "monkeytype"
      ? "ApeKey"
      : rules(platform)[0] === "manual"
        ? "manual"
        : "public";
  const minSeconds = platform === "codeforces" ? 3 : 60;
  const validate = (h: string) =>
    auth === "manual" || (/^[a-zA-Z0-9_.-]{1,64}$/.test(h) && !/^\.+$/.test(h));
  async function load(handle: string, key?: string) {
    if (rules(platform)[0] === "Daily submissions")
      throw Error("Use the calendar connection");
    if (auth === "manual") throw Error("Manual verification");
    if (!validate(handle)) throw Error("Invalid username");
    if (auth === "ApeKey" && !key) throw Error("Authentication required");
    const h = encodeURIComponent(handle);
    const url: Record<string, string> = {
      codeforces:
        "https://codeforces.com/api/user.status?handle=" +
        h +
        "&from=1&count=500",
      github:
        "https://api.github.com/users/" + h + "/events/public?per_page=100",
      codewars:
        "https://www.codewars.com/api/v1/users/" +
        h +
        "/code-challenges/completed?page=0",
      monkeytype: "https://api.monkeytype.com/results?limit=1000",
    };
    const bucket =
      platform === "github" ? platform + ":" + handle.toLowerCase() : platform;
    if (request === fetch && (next.get(bucket) ?? 0) > Date.now())
      throw Error("Rate limited");
    if (request === fetch) next.set(bucket, Date.now() + minSeconds * 1000);
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 15000);
    try {
      if (platform === "monkeytype") {
        const last = await request("https://api.monkeytype.com/results/last", {
          signal: controller.signal,
          redirect: "error",
          headers: { Authorization: "ApeKey " + key },
        });
        if (!last.ok)
          throw Error(
            last.status === 429 ? "Rate limited" : "Check Monkeytype ApeKey",
          );
        const result = await last.json();
        if (result.data?.name?.toLowerCase() !== handle.toLowerCase())
          throw Error("Check Monkeytype username and ApeKey");
      }
      const res = await request(url[platform], {
        signal: controller.signal,
        redirect: "error",
        headers:
          auth === "ApeKey"
            ? { Authorization: "ApeKey " + key }
            : { Accept: "application/json", "User-Agent": "The-Remainder" },
      }).catch(() => {
        throw Error("Offline or unreachable");
      });
      if (platform === "github" && res.status === 304)
        throw new UnchangedEvents();
      const wait = Math.max(
        Number(res.headers.get("x-poll-interval")) || 0,
        Number(res.headers.get("retry-after")) || 0,
      );
      if (request === fetch && wait > minSeconds)
        next.set(bucket, Date.now() + wait * 1000);
      if (
        [429, 479].includes(res.status) ||
        (res.headers.get("x-ratelimit-remaining") === "0" && !res.ok)
      )
        throw Error("Rate limited");
      if ([401, 403, 470, 471, 472].includes(res.status))
        throw Error("Authentication required");
      if (res.status === 404) throw Error("Invalid username");
      const data = await res.json().catch(() => null);
      if (platform === "codeforces" && /not found/i.test(data?.comment))
        throw Error("Invalid username");
      if (!res.ok || !data) throw Error("API unavailable");
      const rows =
        platform === "codeforces"
          ? data.result
          : platform === "github"
            ? data
            : data.data;
      if (!Array.isArray(rows)) throw Error("API unavailable");
      if (platform === "github") {
        for (
          let page = 2;
          page <= 3 &&
          rows.length === (page - 1) * 100 &&
          Date.parse(rows[rows.length - 1].created_at) > Date.now() - 86400000;
          page++
        ) {
          const more = await request(url.github + "&page=" + page, {
            headers: {
              Accept: "application/vnd.github+json",
              "User-Agent": "The-Remainder",
            },
            redirect: "error",
            signal: controller.signal,
          });
          if (!more.ok)
            throw Error(
              more.status === 429 ? "Rate limited" : "GitHub page unavailable",
            );
          const batch = await more.json();
          if (!Array.isArray(batch)) throw Error("GitHub page unavailable");
          rows.push(...batch);
        }
      }
      return rows.map((r): Evidence => {
        const id = r.id ?? r._id;
        const at =
          platform === "github"
            ? Date.parse(r.created_at)
            : platform === "codewars"
              ? Date.parse(r.completedAt)
              : platform === "codeforces"
                ? r.creationTimeSeconds * 1000
                : r.timestamp;
        if (
          platform === "monkeytype" &&
          r.name &&
          r.name.toLowerCase() !== handle.toLowerCase()
        )
          throw Error("ApeKey belongs to another account");
        if (
          !id ||
          !Number.isFinite(at) ||
          at < 1e11 ||
          !Number.isFinite(new Date(at).getTime())
        )
          throw Error("API unavailable");
        const cf = platform === "codeforces";
        return {
          platform,
          handle,
          id: String(id),
          at,
          accepted: !cf || r.verdict === "OK",
          type:
            platform === "github"
              ? r.type
              : platform === "monkeytype"
                ? "test"
                : "submission",
          title:
            platform === "monkeytype"
              ? [
                  r.wpm + " WPM",
                  r.acc + "% accuracy",
                  r.testDuration + "s",
                  r.mode,
                  r.rawWpm != null ? "Raw " + r.rawWpm : "",
                  r.consistency != null ? r.consistency + "% consistency" : "",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : cf
                ? [
                    r.problem?.index,
                    r.problem?.name,
                    r.verdict,
                    r.programmingLanguage,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : (r.problem?.name ?? r.repo?.name ?? r.name ?? "Typing test"),
          problem: cf
            ? [
                r.problem.contestId ?? r.problem.problemsetName,
                r.problem.index,
              ].join("/")
            : String(id),
          source: "api",
          confidence: "direct",
          ...(platform === "monkeytype"
            ? { wpm: r.wpm, accuracy: r.acc, seconds: r.testDuration }
            : {}),
        };
      });
    } finally {
      clearTimeout(timeout);
    }
  }
  return {
    url: platform === "custom" ? "" : "https://" + catalog[platform][1],
    auth,
    validate,
    minSeconds,
    daily: progress,
    recent(handle, key) {
      const id = JSON.stringify([platform, handle]);
      if (auth !== "public" || request !== fetch) return load(handle, key);
      const active = pending.get(id);
      if (active) return active;
      const result = load(handle, key).finally(() => pending.delete(id));
      pending.set(id, result);
      return result;
    },
  };
}
