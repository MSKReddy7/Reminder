import React, { useEffect, useState, useMemo } from "react";
import {
  AppState,
  View,
  Linking,
  Alert,
  StatusBar,
  ScrollView,
} from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  clock,
  daysBack,
  midnight,
  stage,
  progress,
  streak,
  quiet,
} from "../../../packages/reminder-engine";
import { catalog } from "../../../packages/platform-adapters";
import { profileLink } from "../../../packages/platform-adapters/profiles";
import { useModel, query, resting, sync } from "./store";
import { Page, Card, T, Button, Row, Ring, useColors } from "./ui";
import Platforms from "./Platforms";
import Settings from "./Settings";
import { schedule } from "./native";
const Stack = createNativeStackNavigator();
const fmt = (n: number) => Math.floor(n / 60) + "h " + (n % 60) + "m";
function useClock() {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const tick = () => {
      useModel.getState().roll();
      set(Date.now());
    };
    tick();
    const timer = setInterval(tick, 15000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") tick();
    });
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);
  return now;
}
function useDaily() {
  const m = useModel(),
    tick = useClock(),
    now = Date.now(),
    o = m.options,
    { day, minute, time } = clock(now, o.zone);
  const end = useMemo(() => midnight(now, o.zone), [day, o.zone]);
  const goals = m.accounts
    .filter((a) => a.enabled)
    .map((a) => ({ ...a, ...progress(a, m.events, now, o.zone) }));
  const pending = goals.filter((a) => !a.done),
    done = goals.length - pending.length;
  const paused = resting(day, o) || o.pause > now;
  const plan = stage(minute, paused ? 0 : pending.length, o.minutes);
  const records = m.archive.map((d) => ({
    ...d,
    result: d.results.every((r) => r.status === "done")
      ? ("done" as const)
      : d.results.some((r) => r.status === "missed")
        ? ("missed" as const)
        : ("unknown" as const),
  }));
  const stats = streak([
    ...records.map((d) => d.result),
    ...(done && pending.length === 0 ? ["done" as const] : []),
  ]);
  return {
    tick,
    m,
    now,
    o,
    day,
    minute,
    time,
    end,
    goals,
    pending,
    done,
    paused,
    plan,
    records,
    stats,
  };
}
function Monitor() {
  const { m, tick, now, o, end, day, goals, pending, paused, plan, minute } =
    useDaily();
  const isQuiet = quiet(minute, o.quietStart, o.quietEnd);
  useEffect(() => {
    const model = useModel.getState();
    if (!model.options.vacation)
      for (const account of model.accounts) {
        if (
          account.enabled &&
          account.rule !== "manual" &&
          Date.now() - (account.checked ?? 0) > 65000
        )
          void model.refresh(account.id);
      }
  }, []);
  useEffect(() => {
    const pull = () => {
      if (AppState.currentState === "active") void sync(false).catch(() => {});
    };
    pull();
    const timer = setInterval(pull, 300000);
    return () => clearInterval(timer);
  }, []);
  const payload = JSON.stringify({
    ...o,
    end,
    day,
    paused,
    goals: goals.map((a) => ({ name: a.name, url: a.url, done: a.done })),
  });
  useEffect(() => {
    const reconcile = () =>
      schedule(payload).catch((e) =>
        console.warn("Scheduling unavailable", String(e)),
      );
    void reconcile();
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "active" && Date.now() < end) void reconcile();
    });
    return () => listener.remove();
  }, [payload, plan.level, isQuiet]);
  useEffect(() => {
    if (paused || AppState.currentState !== "active") return;
    for (const a of pending) {
      if (a.rule !== "manual" && now - (a.checked ?? 0) >= plan.poll * 60000) {
        const last = query.getQueryState(["recent", a.id])?.errorUpdatedAt ?? 0;
        if (now - last >= Math.max(120000, plan.poll * 60000))
          void m.refresh(a.id);
      }
    }
  }, [tick, paused]);
  return null;
}
function Today({ navigation }: any) {
  const {
      m,
      now,
      o,
      day,
      minute,
      time,
      end,
      goals,
      pending,
      done,
      paused,
      plan,
      stats,
    } = useDaily(),
    c = useColors();
  const stamp = (at?: number) =>
    at
      ? clock(at, o.zone).day === day
        ? clock(at, o.zone).time
        : clock(at, o.zone).day
      : "—";
  const go = (screen: string) => () => navigation.navigate(screen);
  return (
    <Page>
      <Row>
        <View style={{ flex: 1 }}>
          <T size={13} color={c.green} bold>
            {day} / {time}
          </T>
          <T size={30} bold>
            The Remainder
          </T>
        </View>
        <Button label="Settings" on={go("Settings")} />
      </Row>
      {!goals.length ? (
        <Card>
          <T color={c.green} bold>
            01 / DAILY PRACTICE
          </T>
          <T size={28} bold>
            What will you practise today?
          </T>
          <T color={c.dim}>
            Choose your platforms and targets. Public accounts are checked while
            the app is active. Other goals can be logged manually.
          </T>
          <Button label="Choose platforms" active on={go("Platforms")} />
          <Button label={"Set reminders · " + o.zone} on={go("Settings")} />
        </Card>
      ) : (
        <>
          <Card>
            <Row>
              <Ring percent={Math.round((100 * done) / goals.length)} />
              <View style={{ flex: 1, minWidth: 110, gap: 6 }}>
                <T size={23} bold>
                  {done} of {goals.length}
                </T>
                <T color={pending.length ? c.warn : c.green} bold>
                  {pending.length
                    ? pending.length + " remaining"
                    : "All goals met!"}
                </T>
                <T color={c.dim}>
                  {paused
                    ? "Paused"
                    : !pending.length
                      ? "Reminders cleared"
                      : !o.notify && !o.alarm && !o.float
                        ? "Reminders off"
                        : quiet(minute, o.quietStart, o.quietEnd)
                          ? "Quiet hours"
                          : plan.level >= 3 && o.alarm
                            ? "Alarm stage"
                            : plan.level >= 2 && o.float
                              ? "Floating stage"
                              : plan.level >= 1 && o.notify
                                ? "Notification stage"
                                : "Monitoring"}
                </T>
              </View>
            </Row>
            <Row>
              <T color={c.dim}>
                Reset in {fmt(Math.ceil((end - now) / 60000))}
              </T>
              {!paused &&
                pending.length > 0 &&
                o.minutes
                  .filter(
                    (start, i) =>
                      start > minute &&
                      [o.notify, o.float, o.alarm][i] &&
                      !quiet(start, o.quietStart, o.quietEnd),
                  )
                  .slice(0, 1)
                  .map((start) => (
                    <T key={start} color={c.dim}>
                      Next reminder in {fmt(start - minute)}
                    </T>
                  ))}
            </Row>
          </Card>
          <Row>
            <T bold color={c.green}>
              {stats.current} day streak
            </T>
            <T color={c.dim}>Best {stats.best}</T>
            <View style={{ flex: 1 }} />
            <Button label="History" on={go("History")} />
          </Row>
        </>
      )}
      <Row>
        <T size={20} bold>
          Daily goals
        </T>
        <View style={{ flex: 1 }} />
        <Button label="Manage +" on={go("Platforms")} />
      </Row>
      {goals.map((a) => {
        const recent = m.events.filter(
          (e) =>
            e.handle === a.handle && e.platform === a.platform && e.at <= now,
        );
        const last = recent[0];
        const profile = profileLink(a);
        return (
          <Card key={a.id}>
            <Row>
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 13,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: catalog[a.platform][2],
                }}
              >
                <T color="#101317" bold>
                  {a.name.slice(0, 2).toUpperCase()}
                </T>
              </View>
              <View style={{ flex: 1 }}>
                <T bold size={17}>
                  {a.name}
                </T>
                <T color={c.dim} size={13}>
                  {a.handle}
                </T>
              </View>
              <T color={a.done ? c.green : a.error ? c.dim : c.warn} bold>
                {a.count} / {a.target}
              </T>
            </Row>
            <View
              style={{ height: 5, borderRadius: 4, backgroundColor: c.line }}
            >
              <View
                style={{
                  borderRadius: 4,
                  height: 5,
                  width: (Math.min(100, (100 * a.count) / a.target) +
                    "%") as any,
                  backgroundColor: a.done ? c.green : c.warn,
                }}
              />
            </View>
            <T color={a.done ? c.green : c.dim}>
              {a.done ? "Completed" : a.error ? "Unknown" : "Pending"} ·{" "}
              {a.manual
                ? "Manual entry"
                : a.rule === "manual"
                  ? "Manual verification"
                  : a.rule === "LeetHub"
                    ? "LeetHub via GitHub"
                    : a.publicOnly
                      ? "Public test count"
                      : a.rule}
              {m.busy.includes(a.id)
                ? " · Syncing…"
                : a.error
                  ? " · " + a.error
                  : ""}
            </T>
            {a.rule === "manual" ? (
              <T size={13} color={c.dim}>
                Open your profile to check activity, then log each practice
                session here.
              </T>
            ) : (
              <>
                {a.publicOnly && a.profileStats && (
                  <T size={13} color={c.dim}>
                    {a.profileStats.tests} lifetime tests ·{" "}
                    {a.wpm || a.accuracy || a.seconds
                      ? "Add your ApeKey to verify thresholds."
                      : "Tracking increases since the first check today. Earlier tests require an ApeKey or manual entry."}
                  </T>
                )}
                {a.rule === "LeetHub" && (
                  <T size={13} color={c.dim}>
                    Using solution commit time from {a.repository}. Unsynced
                    solves may be missing.
                  </T>
                )}
                {last && (
                  <T size={14} bold>
                    {last.title} · {stamp(last.at)}
                  </T>
                )}
                <T size={13} color={c.dim}>
                  Today {a.count} · {recent.length} saved activities · Last sync{" "}
                  {stamp(a.checked)}
                </T>
              </>
            )}
            <Row>
              <Button
                label="Practise ↗"
                active={!a.done}
                on={() =>
                  Linking.openURL(a.url).catch(() =>
                    Alert.alert("Cannot open website"),
                  )
                }
              />
              {a.rule !== "manual" && (
                <Button label="Refresh" on={() => m.refresh(a.id)} />
              )}
              {profile !== a.url && (
                <Button
                  label="Profile ↗"
                  on={() =>
                    Linking.openURL(profile).catch(() =>
                      Alert.alert("Cannot open profile"),
                    )
                  }
                />
              )}
              {recent.length > 0 && (
                <Button
                  label="Activity"
                  on={() =>
                    Alert.alert(
                      a.name + " · Recent activity",
                      recent
                        .slice(0, 8)
                        .map((e) => {
                          const t = clock(e.at, o.zone);
                          return (
                            t.day +
                            " " +
                            t.time +
                            "  ·  " +
                            e.title +
                            " (" +
                            (e.source === "manual"
                              ? "manual"
                              : e.type === "submission"
                                ? e.accepted
                                  ? "accepted"
                                  : "attempt"
                                : e.type) +
                            ")"
                          );
                        })
                        .join("\n\n"),
                    )
                  }
                />
              )}
              {!a.done &&
                (a.rule === "manual" ||
                  a.error ||
                  a.publicOnly ||
                  a.rule === "LeetHub") && (
                  <Button
                    label="Log +1"
                    on={() =>
                      Alert.alert("Log one manual activity?", a.name, [
                        { text: "Cancel" },
                        { text: "Log", onPress: () => m.record(a) },
                      ])
                    }
                  />
                )}
            </Row>
          </Card>
        );
      })}
    </Page>
  );
}
function History() {
  const { records, m, stats, day } = useDaily(),
    c = useColors();
  const lookup = new Map(records.map((row) => [row.day, row]));
  const dates = Array.from({ length: 364 }, (_, i) => daysBack(day, 364 - i));
  const scroll = React.useRef<ScrollView>(null);
  return (
    <Page>
      <T bold size={30}>
        History
      </T>
      <Card>
        <T bold>
          Streak {stats.current} / Best {stats.best}
        </T>
        <T color={c.dim} size={13}>
          Past 52 weeks · green complete, red missed
        </T>
        <ScrollView
          ref={scroll}
          horizontal
          onContentSizeChange={() =>
            scroll.current?.scrollToEnd({ animated: false })
          }
        >
          <View style={{ height: 119, flexWrap: "wrap", gap: 4 }}>
            {dates.map((date) => {
              const d = lookup.get(date);
              return (
                <View
                  accessible
                  accessibilityLabel={date + " " + (d?.result ?? "No record")}
                  key={date}
                  style={{
                    width: 13,
                    height: 13,
                    borderRadius: 3,
                    backgroundColor:
                      d?.result === "done"
                        ? c.green
                        : d?.result === "missed"
                          ? "#f26973"
                          : c.line,
                  }}
                />
              );
            })}
          </View>
        </ScrollView>
        {!records.length && (
          <T color={c.dim}>Your first daily report appears after midnight.</T>
        )}
        {[7, 30, 365].map((n) => {
          const rows = records.filter(
              (r) => r.day >= daysBack(day, n) && r.day < day,
            ),
            hit = rows.filter((d) => d.result === "done").length,
            miss = rows.filter((d) => d.result === "missed").length;
          return (
            <T key={n}>
              {n} days · {hit} complete · {miss} missed ·{" "}
              {hit + miss ? Math.round((100 * hit) / (hit + miss)) + "%" : "—"}
            </T>
          );
        })}
      </Card>
      <Card>
        <T bold>{m.events.length} saved activities</T>
        {m.events.slice(0, 10).map((e) => {
          const date = clock(e.at, m.options.zone);
          return (
            <View
              key={JSON.stringify([e.platform, e.handle, e.id])}
              style={{ gap: 3 }}
            >
              <T size={12} color={c.dim}>
                {date.day} · {date.time} · {catalog[e.platform][0]}
              </T>
              <T>
                {e.title} ·{" "}
                {e.source === "manual"
                  ? "Manual"
                  : e.type === "submission"
                    ? e.accepted
                      ? "Accepted"
                      : "Attempt"
                    : e.type}
              </T>
            </View>
          );
        })}
        {m.accounts.map((a) => {
          const rows = records.flatMap((d) =>
            d.results.filter((r) => r.id === a.id),
          );
          const counted = rows.filter(
            (r) => r.status === "done" || r.status === "missed",
          );
          const pct = counted.length
            ? (100 * counted.filter((r) => r.status === "done").length) /
              counted.length
            : 0;
          return (
            <View key={a.id} style={{ gap: 7 }}>
              <T>
                {a.name} · {rows.reduce((n, r) => n + r.count, 0)} archived ·
                streak {streak(rows.map((r) => r.status)).current}
              </T>
              <View
                style={{ backgroundColor: c.line, borderRadius: 3, height: 6 }}
              >
                <View
                  style={{
                    width: `${pct}%`,
                    backgroundColor: catalog[a.platform][2],
                    height: 6,
                    borderRadius: 3,
                  }}
                />
              </View>
            </View>
          );
        })}
        {m.events
          .filter((e) => e.wpm != null)
          .slice(0, 15)
          .map((e) => (
            <T key={e.id}>
              {clock(e.at, m.options.zone).day} · {e.wpm} WPM · {e.accuracy}%
            </T>
          ))}
      </Card>
      {records
        .slice()
        .reverse()
        .map((d) => (
          <Card key={d.day}>
            <T bold>{d.day}</T>
            {d.results.map((r) => (
              <T key={r.id}>
                {r.name} · {r.count} · {r.status}
              </T>
            ))}
          </Card>
        ))}
    </Page>
  );
}
export default function App() {
  const c = useColors();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
          <StatusBar
            barStyle={c.bg === "#f2f5f4" ? "dark-content" : "light-content"}
          />
          <QueryClientProvider client={query}>
            <Monitor />
            <NavigationContainer>
              <Stack.Navigator
                screenOptions={{
                  headerStyle: { backgroundColor: c.bg },
                  headerTintColor: c.fg,
                  headerShadowVisible: false,
                  headerTitle: "",
                }}
              >
                <Stack.Screen
                  name="Today"
                  component={Today}
                  options={{ headerShown: false }}
                />
                <Stack.Screen name="Platforms" component={Platforms} />
                <Stack.Screen name="Settings" component={Settings} />
                <Stack.Screen name="History" component={History} />
              </Stack.Navigator>
            </NavigationContainer>
          </QueryClientProvider>
        </SafeAreaView>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
