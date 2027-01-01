import { refreshWindow } from "./nextTimes";
import { dailyProgress } from "./dailyProgress";
import { canSync } from "../../../packages/platform-adapters/profiles";
import * as Background from "expo-background-task";
import { AppRegistry, Platform } from "react-native";
import * as Tasks from "expo-task-manager";
import * as N from "expo-notifications";
import {
  useModel,
  resting,
  request,
  sync,
  cloud,
  needsDateCheck,
  recordPass,
} from "./store";
import { checkSlot, clock, midnight } from "../../../packages/reminder-engine";
import { schedule, permission } from "./native";
const task = "remainder-refresh";
Tasks.defineTask(task, async () => {
  try {
    if (!cloud()) return N.BackgroundNotificationTaskResult.NoData;
    await sync(false);
    await updateReminders();
    return N.BackgroundNotificationTaskResult.NewData;
  } catch {
    return N.BackgroundNotificationTaskResult.Failed;
  }
});
async function updateReminders(verifiedAt = 0) {
  useModel.getState().roll();
  const { accounts, options: o, events } = useModel.getState(),
    now = Date.now(),
    day = clock(now, o.zone).day;
  const goals = accounts
    .filter((a) => a.enabled)
    .map((a) => ({
      platform: a.platform,
      automatic: canSync(a),
      name: a.name,
      url: a.url,
      done: dailyProgress(a, events, now, o.zone).done,
    }));
  await schedule(
    JSON.stringify({
      ...o,
      verifiedAt,
      dateCheck: needsDateCheck(day),
      refreshed: accounts.filter(
        (a) =>
          a.enabled &&
          canSync(a) &&
          !a.error &&
          (a.checked ?? 0) >= checkSlot(verifiedAt) &&
          (a.checked ?? 0) <= now,
      ).length,
      automaticCount: goals.filter((g) => g.automatic).length,
      errors: accounts.filter((a) => a.enabled && canSync(a) && a.error).length,
      day,
      end: midnight(now, o.zone),
      paused: resting(day, o) || o.pause > now,
      goals,
    }),
  );
}
// Remove the previous 15-minute task on upgrade. Android now schedules a
// short WorkManager job that can run the same adapters without an Activity.
export async function retireLegacyTimer() {
  const old = "practice-local-refresh";
  if (Platform.OS === "android" && (await Tasks.isTaskRegisteredAsync(old)))
    await Background.unregisterTaskAsync(old);
}
let pendingCheck: Promise<void> | undefined;
async function runCheck(force: boolean) {
  useModel.getState().roll();
  const now = Date.now(),
    { zone, refreshMinutes } = useModel.getState().options,
    { slot } = refreshWindow(now, zone, refreshMinutes),
    day = clock(now, zone).day,
    changed = needsDateCheck(day);
  const currentDay = () =>
    clock(Date.now(), useModel.getState().options.zone).day;
  const shouldCheck = (id: string) => {
    const m = useModel.getState();
    const a = m.accounts.find((item) => item.id === id);
    if (!a?.enabled || !canSync(a) || currentDay() !== day) return false;
    return (
      force || changed || !dailyProgress(a, m.events, Date.now(), zone).done
    );
  };
  let failed = false;
  const deferred: string[] = [];
  for (const { id } of useModel.getState().accounts) {
    const m = useModel.getState();
    const a = m.accounts.find((item) => item.id === id);
    if (!a || !shouldCheck(id)) continue;
    const last = Math.max(a.checked ?? 0, a.attempted ?? 0);
    if (!force && !changed && last >= slot && last <= Date.now()) continue;
    try {
      if ((await m.refresh(id)) === "deferred") deferred.push(id);
    } catch {
      failed = true;
    }
  }
  // Let other sources finish before waiting for GitHub's next allowed request.
  const deadline = checkSlot(now) + 55000;
  for (const id of deferred) {
    if (Date.now() >= deadline) break;
    if (!shouldCheck(id)) continue;
    try {
      await useModel.getState().refresh(id, deadline);
    } catch {
      failed = true;
    }
  }
  if (currentDay() !== day) {
    await updateReminders();
    return;
  }
  recordPass(day);
  const m = useModel.getState();
  if (
    cloud() &&
    !failed &&
    (force || changed || m.accounts.some((a) => shouldCheck(a.id)))
  )
    void sync(false).catch(() => {});
  await updateReminders(now);
}
export function refreshSelected(force = false) {
  if (!pendingCheck)
    pendingCheck = runCheck(force).finally(() => {
      pendingCheck = undefined;
    });
  return pendingCheck;
}
if (Platform.OS === "android")
  AppRegistry.registerHeadlessTask(
    "PracticeCheck",
    () =>
      async ({ force }: { force: boolean }) => {
        await refreshSelected(force);
      },
  );
export async function push(enable: boolean) {
  if (!enable) {
    await request("/push", "PUT", { token: null });
    if (await Tasks.isTaskRegisteredAsync(task))
      await N.unregisterTaskAsync(task);
    return;
  }
  if (!(await permission())) throw Error("Permission denied");
  const token = (await N.getExpoPushTokenAsync()).data;
  await N.registerTaskAsync(task);
  await request("/push", "PUT", { token });
}
