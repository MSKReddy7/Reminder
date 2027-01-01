import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { importHeatmap } from "./store";
import type { Account } from "../../../packages/shared-types";
async function loadHeatmap(a: Account) {
  try {
    const chosen = await getDocumentAsync({
      type: ["text/html", "text/plain"],
      copyToCacheDirectory: true,
    });
    if (chosen.canceled) return;
    const f = new File(chosen.assets[0].uri);
    try {
      if (f.size > 10000000) throw Error("Choose an HTML file under 10 MB");
      const count = importHeatmap(a, await f.text());
      Alert.alert(a.name, count + " submissions today in the saved heatmap");
    } finally {
      if (f.exists) f.delete();
    }
  } catch (e) {
    Alert.alert(
      "Could not import",
      e instanceof Error ? e.message : "Check the saved HTML file",
    );
  }
}
import { localRefresh } from "./background";
import React, { useEffect, useState, useMemo } from "react";
import {
  AppState,
  View,
  Linking,
  Alert,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import Animated, {
  useSharedValue,
  useReducedMotion,
  useAnimatedScrollHandler,
  useAnimatedStyle,
} from "react-native-reanimated";
import { Orbit } from "./Orbit";
import { Mark, Brand } from "./Marks";
import {
  RefreshCw,
  Bell,
  Clock3,
  Flame,
  Trophy,
  Plus,
  ChevronUp,
  ChevronDown,
  CircleCheck,
  ArrowUpRight,
  LayoutDashboard,
  Layers3,
  ChartNoAxesCombined,
  Settings2,
} from "lucide-react-native";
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
import {
  canSync,
  profileOnly,
  profileLink,
} from "../../../packages/platform-adapters/profiles";
import { useModel, query, resting, sync } from "./store";
import {
  Page,
  Card,
  T,
  Button,
  Row,
  Tap,
  Reveal,
  IconButton,
  Caption,
  useColors,
} from "./ui";
import Platforms from "./Platforms";
import Settings from "./Settings";
import { schedule } from "./native";
const Tabs = createBottomTabNavigator();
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
    .map((a) => ({
      ...a,
      ...progress(a, m.events, now, o.zone),
    }));
  const pending = goals.filter((a) => !a.done && !profileOnly(a)),
    done = goals.filter((a) => a.done).length;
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
  const monitor = !o.vacation && goals.some((a) => canSync(a));
  useEffect(() => {
    void localRefresh(monitor).catch((e) =>
      console.warn("Background refresh unavailable", String(e)),
    );
  }, [monitor]);
  const isQuiet = quiet(minute, o.quietStart, o.quietEnd);
  useEffect(() => {
    const check = () => {
      const model = useModel.getState();
      if (!model.options.vacation)
        for (const account of model.accounts) {
          if (
            account.enabled &&
            canSync(account) &&
            Date.now() - (account.checked ?? 0) >
              (account.rule === "Daily submissions" ? 900000 : 65000)
          )
            void model.refresh(account.id);
        }
    };
    check();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") check();
    });
    return () => sub.remove();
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
    goals: goals
      .filter((a) => !profileOnly(a))
      .map((a) => ({ name: a.name, url: a.url, done: a.done })),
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
    for (const a of goals.filter((x) => !x.done)) {
      if (
        canSync(a) &&
        now - (a.checked ?? 0) >=
          Math.max(
            plan.poll * 60000,
            a.rule === "Daily submissions" ? 900000 : 65000,
          )
      ) {
        const last = query.getQueryState(["recent", a.id])?.errorUpdatedAt ?? 0;
        if (
          now - last >=
          Math.max(
            a.rule === "Daily submissions" ? 900000 : 120000,
            plan.poll * 60000,
          )
        )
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
  const [open, expand] = useState<string | null>(null),
    [filter, select] = useState("All");
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 355 || fontScale > 1.28;
  const pageWidth = Math.min(720, width) - 36;
  const ringSize = Math.min(188, Math.round(((pageWidth - 24) * 5) / 12));
  const scroll = useSharedValue(0),
    reduced = useReducedMotion();
  const onScroll = useAnimatedScrollHandler((event) => {
    scroll.value = event.contentOffset.y;
  });
  const motion = useAnimatedStyle(() => {
    const fraction = reduced ? 0 : Math.min(1, Math.max(0, scroll.value / 240));
    return {
      opacity: 1 - 0.45 * fraction,
      transform: [
        { translateY: fraction * 18 },
        { scale: 1 - 0.04 * fraction },
      ],
    };
  });
  const stamp = (at?: number) =>
    at
      ? clock(at, o.zone).day === day
        ? clock(at, o.zone).time
        : clock(at, o.zone).day
      : "—";
  const date = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: o.zone,
  }).format(now);
  const go = (screen: string) => () => navigation.navigate(screen);
  const tracked = pending.length + done;
  const show = goals.filter(
    (a) =>
      filter === "All" ||
      (filter === "Done" ? a.done : !a.done && !profileOnly(a)),
  );
  const next = o.minutes.find(
    (start, i) =>
      start > minute &&
      [o.notify, o.float, o.alarm][i] &&
      !quiet(start, o.quietStart, o.quietEnd),
  );
  const status = paused
    ? "Paused"
    : !pending.length
      ? "All clear"
      : !o.notify && !o.alarm && !o.float
        ? "Off"
        : quiet(minute, o.quietStart, o.quietEnd)
          ? "Quiet hours"
          : plan.level >= 3 && o.alarm
            ? "Alarm"
            : plan.level >= 2 && o.float
              ? "Floating"
              : plan.level >= 1 && o.notify
                ? "On"
                : "Monitoring";
  const refresh = () => {
    for (const a of goals) if (canSync(a)) void m.refresh(a.id);
  };
  return (
    <Animated.ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        paddingHorizontal: 18,
        paddingTop: 12,
        gap: 16,
        paddingBottom: 36,
        maxWidth: 720,
        width: "100%",
        alignSelf: "center",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <Brand />
        <Row>
          {m.busy.length ? (
            <View style={{ width: 44 }}>
              <ActivityIndicator color={c.green} />
            </View>
          ) : (
            <IconButton
              icon={RefreshCw}
              label="Refresh accounts"
              on={refresh}
            />
          )}
          <IconButton
            icon={Bell}
            label="Reminder settings"
            on={go("Settings")}
          />
        </Row>
      </View>
      {!goals.length ? (
        <Card>
          <View style={{ alignSelf: "center" }}>
            <Orbit percent={0} size={172} />
          </View>
          <T bold size={28}>
            What will you practise today?
          </T>
          <T color={c.dim}>
            Choose a platform and set your first daily target. You can add more
            at any time.
          </T>
          <Button label="Choose platforms" active on={go("Platforms")} />
          <Button label={"Set reminders · " + o.zone} on={go("Settings")} />
        </Card>
      ) : (
        <>
          <Animated.View style={motion}>
            <Card
              style={{
                padding: 0,
                gap: 0,
                overflow: "hidden",
                borderWidth: 1,
                borderColor: c.line,
                borderRadius: 26,
              }}
            >
              <View
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 12,
                  flexDirection: compact ? "column" : "row",
                  alignItems: "center",
                }}
              >
                <View
                  style={{
                    flex: compact ? undefined : 7,
                    paddingLeft: compact ? 0 : 8,
                    paddingTop: compact ? 6 : 0,
                    gap: 6,
                    alignItems: compact ? "center" : "flex-start",
                  }}
                >
                  <T color={c.dim} size={13} bold>
                    {date}
                  </T>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "baseline",
                      gap: 7,
                    }}
                  >
                    <T
                      size={56}
                      bold
                      style={{ letterSpacing: -3, lineHeight: 65 }}
                    >
                      {done}
                    </T>
                    <T size={28} color={c.dim} style={{ letterSpacing: -1 }}>
                      {" "}
                      / {tracked}
                    </T>
                  </View>
                  <T bold size={17}>
                    {!tracked
                      ? "Connect a source"
                      : pending.length
                        ? "Goals complete"
                        : "All tracked goals met!"}
                  </T>
                  <Row>
                    <Clock3 size={14} color={c.dim} />
                    <T color={c.dim} size={13}>
                      {fmt(Math.ceil((end - now) / 60000))} left
                    </T>
                  </Row>
                </View>
                <View
                  style={{
                    flex: compact ? undefined : 5,
                    alignItems: "center",
                  }}
                >
                  <Orbit
                    size={compact ? 146 : ringSize}
                    percent={Math.round((100 * done) / Math.max(1, tracked))}
                  />
                </View>
              </View>
              <View
                style={{
                  flexDirection: "row",
                  borderTopWidth: 1,
                  borderColor: c.line,
                  marginHorizontal: 16,
                  paddingVertical: 16,
                }}
              >
                {(
                  [
                    {
                      label: "Streak",
                      value: stats.current + "d",
                      icon: Flame,
                    },
                    { label: "Best", value: stats.best + "d", icon: Trophy },
                    { label: "Reminders", value: status, icon: Bell },
                  ] as const
                ).map(({ label, value, icon: Icon }, i) => (
                  <View
                    key={label}
                    style={{
                      flex: 4,
                      borderLeftWidth: i ? 1 : 0,
                      borderColor: c.line,
                    }}
                  >
                    <Tap
                      label={label + " " + value}
                      on={go(i === 2 ? "Settings" : "History")}
                      style={{ alignItems: "center", gap: 4 }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                        }}
                      >
                        <Icon size={16} color={c.green} />
                        <T bold size={compact ? 13 : 15} lines={1}>
                          {value}
                        </T>
                      </View>
                      <T color={c.dim} size={12}>
                        {label}
                      </T>
                    </Tap>
                  </View>
                ))}
              </View>
            </Card>
          </Animated.View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <T size={22} bold>
              Daily goals
            </T>
            <Tap
              label="Manage platforms"
              on={go("Platforms")}
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Plus color={c.green} size={16} />
              <T bold color={c.green} size={14}>
                Manage
              </T>
            </Tap>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginTop: -13,
              gap: 6,
            }}
          >
            {["All", "Pending", "Done"].map((x, i) => (
              <Tap
                key={x}
                selected={x === filter}
                label={x + " goals"}
                on={() => {
                  select(x);
                  expand(null);
                }}
                style={{
                  minHeight: 40,
                  paddingHorizontal: 13,
                  alignItems: "center",
                  borderRadius: 20,
                  backgroundColor: x === filter ? c.green : c.card,
                }}
              >
                <T
                  bold
                  size={13}
                  color={x === filter ? (c.light ? "#fff" : "#072419") : c.dim}
                >
                  {x} {[goals.length, pending.length, done][i]}
                </T>
              </Tap>
            ))}
          </View>
          <View
            style={{
              borderRadius: 22,
              backgroundColor: c.card,
              paddingHorizontal: 14,
            }}
          >
            {filter === "All" && tracked < goals.length && (
              <T size={13} color={c.dim} style={{ paddingTop: 14 }}>
                {goals.length - tracked} saved heatmaps · no background checks
              </T>
            )}
            {show.length === 0 && (
              <View style={{ padding: 22, alignItems: "center" }}>
                <T color={c.dim}>
                  {filter === "Pending"
                    ? "All goals met!"
                    : "No completed goals yet."}
                </T>
              </View>
            )}
            {show.map((a, i) => {
              const recent = m.events.filter(
                (e) =>
                  e.handle === a.handle &&
                  e.platform === a.platform &&
                  e.at <= now,
              );
              const last = recent.find(
                  (e) =>
                    a.rule !== "Daily submissions" || e.type === "calendar",
                ),
                profile = profileLink(a),
                expanded = open === a.id;
              const source = a.manual
                ? "Manual entry"
                : a.rule === "manual"
                  ? "Manual"
                  : a.publicOnly
                    ? "Public count"
                    : "Auto";
              const busy = m.busy.includes(a.id);
              const subtitle = busy
                ? "Syncing…"
                : (a.error ??
                  (a.done
                    ? "Completed"
                    : profileOnly(a)
                      ? "Import heatmap"
                      : source));
              return (
                <Reveal
                  key={a.id}
                  index={i + 1}
                  style={{ borderTopWidth: i ? 1 : 0, borderColor: c.line }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <View style={{ flex: 1 }}>
                      <Tap
                        label={
                          a.name +
                          ", " +
                          a.count +
                          " of " +
                          a.target +
                          ", " +
                          subtitle +
                          ", details"
                        }
                        expanded={expanded}
                        on={() => expand(expanded ? null : a.id)}
                        style={{ paddingVertical: 15 }}
                      >
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 12,
                          }}
                        >
                          <Mark id={a.platform} done={a.done} />
                          <View style={{ flex: 1, gap: 4 }}>
                            <View
                              style={{
                                flexDirection: "row",
                                gap: 5,
                                alignItems: "center",
                              }}
                            >
                              <T
                                bold
                                size={16}
                                lines={1}
                                style={{ flexShrink: 1 }}
                              >
                                {a.name}
                              </T>
                              {expanded ? (
                                <ChevronUp size={14} color={c.dim} />
                              ) : (
                                <ChevronDown size={14} color={c.dim} />
                              )}
                            </View>
                            <T
                              size={12}
                              color={a.done ? c.green : c.dim}
                              lines={1}
                            >
                              {a.handle} · {subtitle}
                            </T>
                          </View>
                          {profileOnly(a) && !a.done ? null : a.done ? (
                            <CircleCheck size={21} color={c.green} />
                          ) : (
                            <T bold size={14}>
                              {a.count}
                              <T size={14} color={c.dim}>
                                {" "}
                                / {a.target}
                              </T>
                            </T>
                          )}
                        </View>
                      </Tap>
                    </View>
                    <Tap
                      label={"Practise on " + a.name}
                      on={() =>
                        Linking.openURL(a.url).catch(() =>
                          Alert.alert("Cannot open website"),
                        )
                      }
                      style={{
                        width: 44,
                        alignItems: "center",
                        marginRight: -5,
                      }}
                    >
                      <ArrowUpRight color={c.green} size={19} />
                    </Tap>
                  </View>
                  {expanded && (
                    <Reveal style={{ gap: 12, paddingBottom: 18 }}>
                      {!profileOnly(a) && (
                        <View
                          style={{
                            height: 4,
                            backgroundColor: c.line,
                            borderRadius: 3,
                          }}
                        >
                          <View
                            style={{
                              height: 4,
                              borderRadius: 3,
                              backgroundColor: c.green,
                              width: `${Math.min(100, (100 * a.count) / a.target)}%`,
                            }}
                          />
                        </View>
                      )}
                      <T bold size={14} color={a.done ? c.green : c.fg}>
                        {a.done
                          ? "Completed"
                          : profileOnly(a)
                            ? "Saved page"
                            : a.error
                              ? "Unknown"
                              : "Pending"}{" "}
                        · {a.manual ? "Manual entry" : a.rule}
                      </T>
                      {profileOnly(a) ? (
                        <>
                          <T color={c.dim}>
                            Open your profile and save its HTML with the
                            heatmap. Import it here to count submissions
                            locally. This site does not support background
                            checks.
                          </T>
                          <Button
                            label="Import saved HTML"
                            on={() => loadHeatmap(a)}
                          />
                        </>
                      ) : a.rule === "manual" ? (
                        <T size={13} color={c.dim}>
                          Open your profile to check activity, then log each
                          practice session here.
                        </T>
                      ) : (
                        <>
                          {a.rule === "Daily submissions" && (
                            <T size={13} color={c.dim}>
                              Submission calendar · All attempts count
                              {a.platform === "leetcode" ? " · UTC dates" : ""}
                            </T>
                          )}
                          {a.calendarStats && (
                            <T size={13} color={c.dim}>
                              Streak {a.calendarStats.streak} days ·{" "}
                              {a.calendarStats.active} active days in{" "}
                              {a.calendarStats.year}
                            </T>
                          )}
                          {a.platform === "github" && (
                            <T size={13} color={c.dim}>
                              Repositories today ·{" "}
                              {[
                                ...new Set(
                                  recent
                                    .filter(
                                      (e) =>
                                        e.type === "PushEvent" &&
                                        clock(e.at, o.zone).day === day,
                                    )
                                    .map((e) => e.title),
                                ),
                              ].join(", ") || "None"}
                            </T>
                          )}
                          {a.platform === "monkeytype" &&
                            a.publicOnly &&
                            a.profileStats && (
                              <T size={13} color={c.dim}>
                                {a.profileStats.tests} lifetime tests ·{" "}
                                {a.wpm || a.accuracy || a.seconds
                                  ? "Add your ApeKey to verify thresholds."
                                  : "Tracking increases since the first check today. Earlier tests require an ApeKey."}
                              </T>
                            )}

                          {last && (
                            <T size={14} bold>
                              {last.title} · {last.day ?? stamp(last.at)}
                            </T>
                          )}
                          <T size={13} color={c.dim}>
                            Today {a.count} · {recent.length} saved activities ·
                            Last sync {stamp(a.checked)}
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
                        {canSync(a) && (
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
                                      (e.day ?? t.day + " " + t.time) +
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
                        {!a.done && a.rule === "manual" && (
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
                    </Reveal>
                  )}
                </Reveal>
              );
            })}
          </View>
          <T color={c.dim} size={12} style={{ textAlign: "center" }}>
            {time} · {o.zone}
            {next && !paused && pending.length
              ? " · Next reminder in " + fmt(next - minute)
              : ""}
          </T>
        </>
      )}
    </Animated.ScrollView>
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
                {e.day ?? date.day + " · " + date.time} ·{" "}
                {catalog[e.platform][0]}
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
                    backgroundColor: c.green,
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
          <StatusBar barStyle={c.light ? "dark-content" : "light-content"} />
          <QueryClientProvider client={query}>
            <Monitor />
            <NavigationContainer>
              <Tabs.Navigator
                screenOptions={({ route }) => ({
                  headerShown: false,
                  tabBarHideOnKeyboard: true,
                  tabBarStyle: {
                    backgroundColor: c.bg,
                    borderTopColor: c.line,
                    height: 68,
                    paddingTop: 8,
                    paddingBottom: 8,
                    elevation: 0,
                  },
                  tabBarActiveTintColor: c.green,
                  tabBarInactiveTintColor: c.dim,
                  tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
                  tabBarIcon: ({ color, focused }) => {
                    const Icon = (
                      {
                        Today: LayoutDashboard,
                        Platforms: Layers3,
                        History: ChartNoAxesCombined,
                        Settings: Settings2,
                      } as Record<string, typeof Settings2>
                    )[route.name];
                    return (
                      <Icon
                        size={22}
                        color={color}
                        strokeWidth={focused ? 2.35 : 1.7}
                      />
                    );
                  },
                })}
                safeAreaInsets={{ bottom: 0 }}
              >
                <Tabs.Screen name="Today" component={Today} />
                <Tabs.Screen name="Platforms" component={Platforms} />
                <Tabs.Screen name="History" component={History} />
                <Tabs.Screen name="Settings" component={Settings} />
              </Tabs.Navigator>
            </NavigationContainer>
          </QueryClientProvider>
        </SafeAreaView>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
