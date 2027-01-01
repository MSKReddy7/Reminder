import { requireOptionalNativeModule } from "expo";
const apple = requireOptionalNativeModule("PracticeKit");
import { NativeModules, Platform } from "react-native";
import * as N from "expo-notifications";
import { clock, quiet } from "../../../packages/reminder-engine";
import type { Options } from "./store";
export const native = NativeModules.Remainder;
N.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});
export async function permission() {
  return (await N.requestPermissionsAsync()).granted;
}
let work = Promise.resolve();
export function schedule(payload: string) {
  work = work
    .catch(() => {})
    .then(async () => {
      if (Platform.OS === "android" && native) return native.update(payload);
      const o: Options & {
        goals: { name: string; done: boolean; url: string }[];
        end: number;
        paused: boolean;
      } = JSON.parse(payload);
      await N.cancelAllScheduledNotificationsAsync();
      const pending = o.goals.filter((a) => !a.done);
      if (!pending.length || o.paused) {
        await N.dismissAllNotificationsAsync();
        await apple?.end();
        await apple?.alarm(0);
        return;
      }
      const minute = clock(Date.now(), o.zone).minute;
      if (
        o.dockEnabled &&
        minute >= Number(o.dockStyle?.start ?? 17 * 60) &&
        !quiet(minute, o.quietStart, o.quietEnd)
      )
        await apple
          ?.show(
            clock(Date.now(), o.zone).day,
            pending.length,
            o.goals.length - pending.length,
            o.end,
            pending
              .map((x) => x.name)
              .join(", ")
              .slice(0, 180),
            pending.slice(0, 6).map((a) => a.url),
          )
          .catch(() => {});
      else await apple?.end();
      if (!o.alarm || quiet(o.minutes[2], o.quietStart, o.quietEnd))
        await apple?.alarm(0);
      const now = Date.now();
      for (const [i, m] of o.minutes.entries()) {
        if (
          ![o.notify, o.float, o.alarm][i] ||
          quiet(m, o.quietStart, o.quietEnd)
        )
          continue;
        let at = now - (now % 60000);
        if (clock(at, o.zone).minute >= m) continue;
        while (at < o.end && clock(at, o.zone).minute < m) at += 60000;
        if (
          i === 2 &&
          at < o.end &&
          (await apple?.alarm(at).catch(() => false))
        )
          continue;
        if (at < o.end)
          await N.scheduleNotificationAsync({
            content: {
              title: pending.length + " goals remaining",
              body: pending.map((a) => a.name).join(", "),
              sound: i === 2 ? "default" : false,
            },
            trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: at },
          });
      }
    });
  return work;
}
export async function test() {
  if (!(await permission()))
    throw Error("Notifications disabled in system settings");
  await N.scheduleNotificationAsync({
    content: {
      title: "The Remainder",
      body: "Your practice reminder is ready.",
      sound: "default",
    },
    trigger: null,
  });
}
