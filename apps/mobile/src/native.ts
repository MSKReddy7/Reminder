import { isScheduledMinute } from "./nextTimes";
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
        minute >= o.minutes[2] &&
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
      const now = Date.now();
      const start = now - (now % 60000);
      let count = 0;
      await apple?.alarm(0);
      if (minute >= o.minutes[2]) await N.dismissAllNotificationsAsync();
      for (let at = start + 60000; at < o.end; at += 60000) {
        const m = clock(at, o.zone).minute;
        if (m < o.minutes[0] || quiet(m, o.quietStart, o.quietEnd)) continue;
        const i = m >= o.minutes[2] ? 2 : m >= o.minutes[1] ? 1 : 0;
        if (!isScheduledMinute(m, o.minutes[i], o.intervals[i])) continue;
        if (i === 2) {
          if (o.dockEnabled) await apple?.alarm(at).catch(() => false);
          break;
        }
        if (!(i ? o.float : o.notify) || count >= 60) continue;
        count++;
        await N.scheduleNotificationAsync({
          content: {
            title: pending.length + " goals remaining",
            body: pending.map((a) => a.name).join(", "),
            sound: i === 1 ? "default" : false,
          },
          trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: at },
        });
      }
    });
  return work;
}
