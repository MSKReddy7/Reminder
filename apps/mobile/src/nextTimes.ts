import { checkSlot, clock, quiet } from "../../../packages/reminder-engine";
import type { Options } from "./store";

export function nextTimes(
  now: number,
  end: number,
  o: Options,
  pending: boolean,
  automatic: boolean,
  unfinishedAutomatic: boolean,
) {
  const nextMinute = checkSlot(now) + 60000;
  const refresh = !automatic
    ? "Off"
    : !unfinishedAutomatic || nextMinute >= end
      ? "Tomorrow · " + clock(end, o.zone).time
      : clock(nextMinute, o.zone).time;
  if (!o.float && !o.dockEnabled) return { alarm: "Off", refresh };
  if (!pending || o.vacation) return { alarm: "None today", refresh };
  const { minute, day } = clock(now, o.zone);
  if (o.rest.includes(new Date(day + "T12:00Z").getUTCDay()))
    return { alarm: "Rest day", refresh };

  // Only the second and third periods ring. Stay aligned to each period's start.
  for (const i of [1, 2]) {
    if (!(i === 1 ? o.float : o.dockEnabled)) continue;
    const start = o.minutes[i],
      step = o.intervals[i];
    const first =
      start + Math.max(0, Math.ceil((minute + 1 - start) / step)) * step;
    for (let m = first; m < (o.minutes[i + 1] ?? 1440); m += step) {
      if (quiet(m, o.quietStart, o.quietEnd)) continue;
      const at = checkSlot(now) + (m - minute) * 60000;
      if (at >= o.pause && at < end)
        return { alarm: clock(at, o.zone).time, refresh };
    }
  }
  return { alarm: "None today", refresh };
}
