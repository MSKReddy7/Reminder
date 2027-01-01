import { clock, midnight } from "../reminder-engine";
import type { Account, Evidence } from "../shared-types";

export const calendarRule = "Daily submissions";
export const heatmapSite = (platform: string) =>
  platform === "codechef" || platform === "tuf";
export const blocked = "Profile access restricted";
export function autoDelay(a: Account) {
  if (heatmapSite(a.platform)) return a.error === blocked ? Infinity : 3600000;
  return a.rule === calendarRule ? 900000 : 65000;
}
const invalid = () => {
  throw Error("Submission calendar unavailable");
};
function dateKey(key: string) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(key);
  if (!m) return invalid();
  const d = m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
  if (
    !Number.isFinite(Date.parse(d)) ||
    new Date(d).toISOString().slice(0, 10) !== d
  )
    return invalid();
  return d;
}
// Aggregate records use the start of the named day for storage. No submission time or verdict is implied.
function records(
  a: Account,
  values: unknown,
  zone: string,
  now: number,
  allowEmpty = false,
) {
  if (!values || typeof values !== "object" || Array.isArray(values))
    return invalid();
  const pairs = Object.entries(values);
  if (!pairs.length && !allowEmpty) return invalid();
  const today = clock(now, zone).day;
  const out: Evidence[] = [];
  const seen = new Set<string>();
  for (const [key, n] of pairs) {
    let day: string;
    if (/^\d{10}(\d{3})?$/.test(key)) {
      const ms = Number(key) * (key.length === 10 ? 1000 : 1);
      day = clock(ms, a.platform === "leetcode" ? "UTC" : zone).day;
    } else day = dateKey(key);
    if (seen.has(day) || !Number.isSafeInteger(n) || n < 0) return invalid();
    seen.add(day);
    if (day > today) continue;
    const noon = Date.parse(day + "T12:00:00Z");
    if (Math.abs(noon - now) > 367 * 86400000) continue;
    let anchor = noon;
    const local = clock(noon, zone);
    const delta = local.day > day ? 1440 : local.day < day ? -1440 : 0;
    anchor += (720 - local.minute - delta) * 60000;
    const start = midnight(anchor - 86400000, zone);
    if (clock(start, zone).day !== day) return invalid();
    const id = "calendar." + day;
    out.push({
      platform: a.platform,
      handle: a.handle,
      id,
      problem: id,
      at: start,
      day,
      units: n,
      accepted: false,
      type: "calendar",
      title: n + (n === 1 ? " submission" : " submissions"),
      source: "api",
      confidence: "indirect",
    });
  }
  return out;
}
export async function calendar(
  a: Account,
  zone: string,
  request: typeof fetch = fetch,
  now = Date.now(),
) {
  if (!/^[a-z0-9_.-]{1,64}$/i.test(a.handle) || /^\.+$/.test(a.handle))
    throw Error("Invalid username");
  const lc = a.platform === "leetcode",
    gfg = a.platform === "gfg";
  const heatmap = heatmapSite(a.platform);
  if (!heatmap && !lc && !gfg && a.platform !== "hackerrank") return invalid();
  const year = new Date(now).getUTCFullYear();
  const [localYear, month] = clock(now, zone).day.split("-");
  const url = heatmap
    ? (a.platform === "codechef"
        ? "https://www.codechef.com/users/"
        : "https://takeuforward.org/profile/") + encodeURIComponent(a.handle)
    : lc
      ? "https://leetcode.com/graphql/"
      : gfg
        ? "https://practiceapi.geeksforgeeks.org/api/v1/user/problems/submissions/"
        : "https://www.hackerrank.com/rest/hackers/" +
          encodeURIComponent(a.handle) +
          "/submission_histories";
  const body = lc
    ? {
        query:
          "query ($username: String!, $year: Int) { matchedUser(username: $username) { userCalendar(year: $year) { streak totalActiveDays submissionCalendar } } }",
        variables: { username: a.handle, year },
      }
    : gfg
      ? {
          handle: a.handle,
          requestType: "getMonthwiseUserSubmissions",
          year: localYear,
          month: String(Number(month)),
        }
      : undefined;
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await request(url, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: controller.signal,
      headers: {
        Accept: heatmap ? "text/html" : "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: JSON.stringify(body),
    }).catch(() => {
      throw Error("Offline or unreachable");
    });
    if (heatmap && ([401, 403, 429].includes(res.status) || res.redirected))
      throw Error(blocked);
    if (!res.ok) throw Error("Calendar request failed (" + res.status + ")");
    if (heatmap)
      return { events: parseHeatmap(a, await res.text(), zone, now), info: {} };
    const raw = await res.json().catch(invalid);
    if (lc) {
      const data = raw?.data?.matchedUser?.userCalendar;
      if (raw?.errors || typeof data?.submissionCalendar !== "string")
        return invalid();
      let values;
      try {
        values = JSON.parse(data.submissionCalendar);
      } catch {
        return invalid();
      }
      return {
        events: records(a, values, zone, now, true),
        info: {
          calendarStats: {
            year,
            streak: Number.isSafeInteger(data.streak) ? data.streak : 0,
            active: Number.isSafeInteger(data.totalActiveDays)
              ? data.totalActiveDays
              : 0,
          },
        },
      };
    }
    if (gfg && raw?.status !== "success") return invalid();
    return {
      events: records(
        a,
        gfg ? raw.result : (raw?.model ?? raw),
        zone,
        now,
        gfg && raw.count === 0,
      ),
      info: {},
    };
  } finally {
    clearTimeout(timer);
  }
}

export function parseHeatmap(
  a: Account,
  html: string,
  zone: string,
  now: number,
) {
  if (
    /<title[^>]*>\s*(?:Just a moment|Access denied|Attention Required|Captcha)/i.test(
      html,
    )
  )
    throw Error(blocked);
  const values: Record<string, number> = Object.create(null);
  function add(day: string, value: unknown) {
    if (typeof value === "string" && /^\d+$/.test(value)) value = Number(value);
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      (day in values && values[day] !== value)
    )
      return invalid();
    values[day] = value;
  }
  if (a.platform === "codechef") {
    const name = html.match(
      /www\.codechef\.com\/users\/([\w.-]+)\/?["']/i,
    )?.[1];
    if (name?.toLowerCase() !== a.handle.toLowerCase()) return invalid();
    const match =
      /userDailySubmissionsStats\s*=\s*(\[[\s\S]*?\]|\{[\s\S]*?\})\s*;/.exec(
        html,
      );
    if (!match) return invalid();
    let parsed;
    try {
      parsed = JSON.parse(match[1]);
    } catch {
      return invalid();
    }
    if (Array.isArray(parsed)) {
      for (const row of parsed) add(dateKey(row?.date), row?.value);
    } else for (const [key, n] of Object.entries(parsed)) add(dateKey(key), n);
  } else if (a.platform === "tuf") {
    const name = html.match(
      /property=["']profile:username["']\s+content=["']([^"']+)["']/i,
    )?.[1];
    if (name?.toLowerCase() !== a.handle.toLowerCase()) return invalid();
    for (const m of html.matchAll(
      /aria-label=["'](\d\d)-(\d\d)-(\d{4}):\s*(\d+)\s+submissions?["']/gi,
    ))
      add(dateKey(m[3] + "-" + m[2] + "-" + m[1]), m[4]);
    if (!(clock(now, zone).day in values))
      throw Error("Today’s heatmap unavailable");
  } else return invalid();
  return records(a, values, zone, now);
}
