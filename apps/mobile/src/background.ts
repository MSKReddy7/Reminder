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
    return N.BackgroundNotificationTaskResult.NewData;
  } catch {
    return N.BackgroundNotificationTaskResult.Failed;
  }
});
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
