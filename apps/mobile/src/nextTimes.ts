import { checkSlot, clock, quiet } from "../../../packages/reminder-engine";
import type { Options } from "./store";

export function isScheduledMinute(minute: number, start: number, step: number) {
  return (
    minute >= start && (step < 60 ? minute % 60 : minute - start) % step === 0
  );
}

export function timeWithSeconds(at: number, zone: string) {
  return (
    clock(at, zone).time +
    ":" +
    String(new Date(at).getUTCSeconds()).padStart(2, "0")
  );
}

export function refreshWindow(now: number, zone: string, minutes = 1) {
  const step = Math.max(1, Math.min(1440, minutes));
  const minute = clock(now, zone).minute;
  const slot = checkSlot(now) - (minute % step) * 60000;
  return { slot, next: slot + step * 60000 };
}

export function countdown(target: number | string, now: number, zone: string) {
  if (typeof target === "string") return target;
  const seconds = Math.max(0, Math.ceil((target - now) / 1000));
  return `${timeWithSeconds(target, zone)} - ${seconds}s`;
}

export function nextTimes(
  now: number,
  end: number,
  o: Options,
  pending: boolean,
  automatic: boolean,
  unfinishedAutomatic: boolean,
) {
  const nextMinute = refreshWindow(now, o.zone, o.refreshMinutes).next;
  const refresh = !automatic
    ? "Off"
    : !unfinishedAutomatic || nextMinute >= end
      ? end
      : nextMinute;
  if (!o.float && !o.dockEnabled) return { alarm: "Off", refresh };
  if (!pending || o.vacation) return { alarm: "None today", refresh };
  const { minute, day } = clock(now, o.zone);
  if (o.rest.includes(new Date(day + "T12:00Z").getUTCDay()))
    return { alarm: "Rest day", refresh };

  // Only the second and third periods ring.
  for (const i of [1, 2]) {
    if (!(i === 1 ? o.float : o.dockEnabled)) continue;
    const start = o.minutes[i],
      step = o.intervals[i];
    for (
      let m = Math.max(start, minute + 1);
      m < (o.minutes[i + 1] ?? 1440);
      m++
    ) {
      if (!isScheduledMinute(m, start, step)) continue;
      if (quiet(m, o.quietStart, o.quietEnd)) continue;
      const at = checkSlot(now) + (m - minute) * 60000;
      if (at >= o.pause && at < end) return { alarm: at, refresh };
    }
  }
  return { alarm: "None today", refresh };
}
