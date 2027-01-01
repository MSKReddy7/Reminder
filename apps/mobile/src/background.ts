import { autoDelay } from "../../../packages/platform-adapters/calendar";
import { canSync } from "../../../packages/platform-adapters/profiles";
import * as Background from "expo-background-task";
import { Platform } from "react-native";
import * as Tasks from "expo-task-manager";
import * as N from "expo-notifications";
import { useModel, resting, request, sync, cloud } from "./store";
import { clock, progress, midnight } from "../../../packages/reminder-engine";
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
async function updateReminders() {
  useModel.getState().roll();
  const { accounts, options: o, events } = useModel.getState(),
    now = Date.now(),
    day = clock(now, o.zone).day;
  const goals = accounts
    .filter((a) => a.enabled)
    .map((a) => ({
      name: a.name,
      url: a.url,
      done: progress(a, events, now, o.zone).done,
    }));
  await schedule(
    JSON.stringify({
      ...o,
      day,
      end: midnight(now, o.zone),
      paused: resting(day, o) || o.pause > now,
      goals,
    }),
  );
}
const localTask = "practice-local-refresh";
Tasks.defineTask(localTask, async () => {
  try {
    const m = useModel.getState();
    if (m.options.vacation) return Background.BackgroundTaskResult.Success;
    await Promise.all(
      m.accounts
        .filter(
          (a) =>
            a.enabled &&
            canSync(a) &&
            Date.now() - (a.attempted ?? a.checked ?? 0) >=
              Math.max(300000, autoDelay(a)),
        )
        .map((a) => m.refresh(a.id)),
    );
    await updateReminders();
    return Background.BackgroundTaskResult.Success;
  } catch {
    return Background.BackgroundTaskResult.Failed;
  }
});
export async function localRefresh(enable: boolean) {
  if (Platform.OS !== "android") return;
  const registered = await Tasks.isTaskRegisteredAsync(localTask);
  if (enable && !registered)
    await Background.registerTaskAsync(localTask, { minimumInterval: 15 });
  if (!enable && registered) await Background.unregisterTaskAsync(localTask);
}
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
