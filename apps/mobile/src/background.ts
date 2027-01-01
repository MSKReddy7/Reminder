import { canSync } from "../../../packages/platform-adapters/profiles";
import * as Background from "expo-background-task";
import { AppRegistry, Platform } from "react-native";
import * as Tasks from "expo-task-manager";
import * as N from "expo-notifications";
import { useModel, resting, request, sync, cloud } from "./store";
import {
  checkSlot,
  clock,
  progress,
  midnight,
} from "../../../packages/reminder-engine";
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
      automatic: canSync(a),
      name: a.name,
      url: a.url,
      done: progress(a, events, now, o.zone).done,
    }));
  await schedule(
    JSON.stringify({
      ...o,
      verifiedAt,
      day,
      end: midnight(now, o.zone),
      paused: resting(day, o) || o.pause > now,
      goals,
    }),
  );
}
// Remove the previous 15-minute task on upgrade. AlarmManager now wakes a
// short WorkManager job that can run the same adapters without an Activity.
export async function retireLegacyTimer() {
  const old = "practice-local-refresh";
  if (Platform.OS === "android" && (await Tasks.isTaskRegisteredAsync(old)))
    await Background.unregisterTaskAsync(old);
}
let pendingCheck: Promise<void> | undefined;
async function runCheck(force: boolean) {
  const m = useModel.getState(),
    o = m.options,
    now = Date.now(),
    day = clock(now, o.zone).day;
  const slot = checkSlot(now, o.zone, o.minutes[0]);
  const selected = m.accounts.filter((a) => a.enabled);
  if (
    !slot ||
    resting(day, o) ||
    o.pause > now ||
    !selected.some((a) => !progress(a, m.events, now, o.zone).done)
  ) {
    await updateReminders();
    return;
  }
  const last = await Promise.allSettled(
    selected
      .filter(
        (a) =>
          canSync(a) &&
          (force || Math.max(a.checked ?? 0, a.attempted ?? 0) < slot),
      )
      .map((a) => m.refresh(a.id)),
  );
  if (cloud() && !last.some((r) => r.status === "rejected"))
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
