import { clock, progress } from "../../../packages/reminder-engine";
import type { Account, Evidence } from "../../../packages/shared-types";

// Moving the clock back within today must not undo an already verified submission.
export function dailyProgress(
  a: Account,
  events: Evidence[],
  now: number,
  zone: string,
) {
  const checked = a.checked ?? 0;
  const observed =
    checked > now && clock(checked, zone).day === clock(now, zone).day
      ? checked
      : now;
  return progress(a, events, observed, zone);
}
