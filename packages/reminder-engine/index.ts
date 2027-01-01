import {
  defaults,
  type Schedule,
  type Goal,
  type Evidence,
} from "../shared-types";
export function quiet(minute: number, start: number, end: number) {
  return start < end
    ? minute >= start && minute < end
    : start > end && (minute >= start || minute < end);
}
const formats = new Map<string, Intl.DateTimeFormat>();
export function clock(now: number, zone: string) {
  let f = formats.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formats.set(zone, f);
  }
  const p = Object.fromEntries(
    f.formatToParts(now).map((x) => [x.type, x.value]),
  );
  return {
    day: [p.year, p.month, p.day].join("-"),
    minute: Number(p.hour) * 60 + Number(p.minute),
    time: p.hour + ":" + p.minute,
  };
}
export function midnight(now: number, zone: string) {
  const day = clock(now, zone).day;
  let low = now,
    high = now + 36 * 3600000;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (clock(mid, zone).day === day) low = mid;
    else high = mid;
  }
  return high;
}
export function matchesGitHubGoal(goal: Goal, event: Evidence) {
  if (goal.platform !== "github") return true;
  if (goal.rule !== "Commits") return event.type !== "Commit";
  return event.type === "Commit" && event.source === "api";
}
export function progress(
  goal: Goal,
  events: Evidence[],
  now: number,
  zone: string,
) {
  const day = clock(now, zone).day;
  if (goal.rule === "Daily submissions" || goal.rule === "Saved heatmap") {
    const item = events.find(
      (e) =>
        e.platform === goal.platform &&
        e.handle === goal.handle &&
        e.type === "calendar" &&
        e.day === day &&
        e.source === (goal.rule === "Saved heatmap" ? "file" : "api"),
    );
    const count = item?.units ?? 0;
    return {
      count,
      done: count >= goal.target,
      manual: false,
      last: item?.at ?? 0,
    };
  }
  const today = [
    ...new Map(
      events
        .filter(
          (e) =>
            e.platform === goal.platform &&
            e.handle === goal.handle &&
            matchesGitHubGoal(goal, e) &&
            e.at <= now &&
            clock(e.at, zone).day === day,
        )
        .map((e) => [e.id, e]),
    ).values(),
  ];
  const valid = today.filter(
    (e) =>
      e.source === "manual" ||
      ((goal.rule === "any" || e.accepted) &&
        (!goal.rule.endsWith("Event") || goal.rule === e.type) &&
        (e.wpm ?? 0) >= (goal.wpm ?? 0) &&
        (e.accuracy ?? 0) >= (goal.accuracy ?? 0) &&
        (e.seconds ?? 0) >= (goal.seconds ?? 0)),
  );
  const count =
    goal.rule === "unique" || goal.rule === "Commits"
      ? new Set(valid.map((e) => e.problem)).size
      : valid.length;
  return {
    count,
    done: count >= goal.target,
    manual: valid.some((e) => e.source === "manual"),
    last: today.reduce((a, e) => Math.max(a, e.at), 0),
  };
}
export function checkSlot(now: number) {
  return Math.floor(now / 60000) * 60000;
}
export function stage(
  minute: number,
  left: number,
  schedule: Schedule = defaults,
) {
  const level = schedule.filter((m) => m <= minute).length;
  return {
    level: left ? level : 0,
    poll: left && level ? 5 : 0,
    next: left ? (schedule[level] ?? 1440) : 1440,
  };
}
export function daysBack(day: string, n: number) {
  return new Date(Date.parse(day + "T00:00:00Z") - n * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function streak(days: ("done" | "missed" | "unknown" | "rest")[]) {
  let current = 0,
    best = 0;
  for (const result of days) {
    if (result === "done") current++;
    else if (result === "missed") current = 0;
    best = Math.max(best, current);
  }
  return { current, best };
}
