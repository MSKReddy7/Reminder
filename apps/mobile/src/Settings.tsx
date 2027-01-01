import Permissions from "./Permissions";
import DockEditor from "./DockEditor";
import {
  Clock3,
  RefreshCw,
  CalendarDays,
  PanelsTopLeft,
  Palette,
  Database,
} from "lucide-react-native";
import Cloud from "./Cloud";
import { restore } from "./store";
import { getDocumentAsync } from "expo-document-picker";
async function importData() {
  try {
    const result = await getDocumentAsync({ type: "application/json" });
    if (result.canceled) return;
    const f = new File(result.assets[0].uri);
    if (f.size > 10_000_000) throw Error();
    const contents = await f.text();
    Alert.alert(
      "Replace all local data?",
      "Only restore your own backups. Keys and permissions must be reconfigured.",
      [
        { text: "Cancel" },
        {
          text: "Restore",
          onPress: () => {
            try {
              restore(contents);
              Alert.alert("Backup restored");
            } catch {
              Alert.alert(
                "Invalid backup, connected server or sync in progress",
              );
            }
          },
        },
      ],
    );
  } catch {
    Alert.alert("Unable to read backup (maximum 10 MB)");
  }
}
import React, { useState } from "react";
import { Alert, Switch, View, Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { useFloatingDock } from "./useFloatingDock";
import { clock, midnight } from "../../../packages/reminder-engine";
import { useModel, erase, backup, type Options } from "./store";
import { native, permission } from "./native";
import { T, Page, Row, Section, Button, Field, useColors } from "./ui";
const human = (m: number) =>
  [Math.floor(m / 60), m % 60].map((n) => String(n).padStart(2, "0")).join(":");
async function share(csv: boolean) {
  const data = backup(),
    file = new File(Paths.cache, "remainder." + (csv ? "csv" : "json"));
  const cell = (s: unknown) =>
    '"' +
    String(s)
      .replace(/^[=+@\-\s]/, "'$&")
      .replace(/"/g, '""') +
    '"';
  file.write(
    csv
      ? [
          "day,platform,count,status",
          ...data.archive.flatMap((d) =>
            d.results.map((r) =>
              [d.day, r.name, r.count, r.status].map(cell).join(","),
            ),
          ),
        ].join("\n")
      : JSON.stringify(data),
  );
  try {
    await shareAsync(file.uri);
  } finally {
    file.delete();
  }
}
export default function Settings() {
  const m = useModel(),
    o = m.options,
    c = useColors(),
    [refresh, setRefresh] = useState(String(o.refreshMinutes)),
    [zone, tz] = useState(o.zone),
    [times, set] = useState(o.minutes.map(human)),
    [from, setFrom] = useState(human(o.quietStart)),
    [until, setUntil] = useState(human(o.quietEnd)),
    [intervals, setIntervals] = useState(o.intervals.map(String));
  function save(p: Partial<Options>) {
    m.save({ options: { ...useModel.getState().options, ...p } });
  }
  const [live, setLive] = useState(false);
  const full = React.useRef(false);
  const { dock } = useFloatingDock({
    dockExpanded: () => {
      full.current = true;
    },
    dockCollapsed: () => {
      full.current = false;
    },
    dockDismissed: () => setLive(false),
    permissionChanged: (v) => {
      if (!v) setLive(false);
    },
  });
  function stopPreview() {
    setLive(false);
    void dock?.endPreview().catch(() => {});
  }
  function renderPreview(expanded: boolean) {
    const enabled = m.accounts.filter((a) => a.enabled);
    const sample = enabled.length
      ? enabled
      : [
          {
            name: "LeetCode",
            platform: "leetcode",
            url: "https://leetcode.com/",
          },
          { name: "GitHub", platform: "github", url: "https://github.com/" },
        ];
    return dock?.show({
      ...o,
      preview: true,
      expanded,
      end: midnight(Date.now(), o.zone),
      goals: sample.map(({ platform, name, url }, i) => ({
        platform,
        name,
        url,
        done: i >= Math.ceil(sample.length / 2),
      })),
    });
  }
  async function preview(expanded: boolean) {
    try {
      if (!dock || !(await dock.requestPermission()))
        return Alert.alert("Allow display over other apps first");
      full.current = expanded;
      await renderPreview(expanded);
      setLive(true);
    } catch (e) {
      Alert.alert(String(e));
    }
  }
  React.useEffect(() => {
    if (!live) return;
    const timeout = setTimeout(stopPreview, 300000);
    return () => clearTimeout(timeout);
  }, [live]);
  React.useEffect(() => {
    if (live) void renderPreview(full.current)?.catch(() => setLive(false));
  }, [o]);
  async function toggleIsland(enabled: boolean) {
    try {
      if (
        enabled &&
        Platform.OS === "android" &&
        !(await dock?.requestPermission())
      )
        return Alert.alert(
          "Allow display over other apps to enable the island",
        );
      if (!enabled && live) stopPreview();
      save({ dockEnabled: enabled });
    } catch (e) {
      Alert.alert(String(e));
    }
  }
  function apply() {
    const minutes = times.map(
      (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)),
    );
    try {
      if (!zone) throw Error();
      clock(Date.now(), zone);
    } catch {
      return Alert.alert("Use an IANA timezone such as Asia/Kolkata");
    }
    if (
      times.some(
        (x, i) =>
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(x) ||
          minutes[i] <= (minutes[i - 1] ?? -1),
      ) ||
      intervals.some((n) => !/^[1-9]\d{0,3}$/.test(n) || Number(n) > 1440)
    )
      return Alert.alert(
        "Use increasing 24-hour start times (HH:mm) and intervals of 1 to 1440 whole minutes.",
      );
    if (![from, until].every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)))
      return Alert.alert("Use HH:mm for quiet hours");
    const [quietStart, quietEnd] = [from, until].map(
      (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)),
    );
    save({
      zone,
      minutes: minutes as Options["minutes"],
      intervals: intervals.map(Number) as Options["intervals"],
      quietStart,
      quietEnd,
    });
    m.roll();
    Alert.alert("Schedule saved");
  }
  return (
    <Page>
      <T bold size={30}>
        Settings
      </T>
      <Permissions />
      <Section
        title="Profile refresh"
        icon={RefreshCw}
        subtitle={
          o.refreshMinutes >= 1440
            ? "At midnight"
            : o.refreshMinutes === 1
              ? "Every minute"
              : "Every " + o.refreshMinutes + " minutes"
        }
      >
        <T color={c.dim}>
          Check unfinished profiles at this interval from midnight. Completed
          profiles rest until the date changes. A new day always starts a fresh
          check, even for intervals of a day or longer.
        </T>
        <Field
          label="Refresh every · minutes"
          value={refresh}
          set={setRefresh}
        />
        <Row>
          {[1, 5, 10, 15, 30, 60].map((n) => (
            <Button
              key={n}
              label={String(n)}
              active={refresh === String(n)}
              on={() => setRefresh(String(n))}
            />
          ))}
        </Row>
        <Button
          label="Save refresh interval"
          active
          on={() => {
            const value = Number(refresh);
            if (
              !/^\d+$/.test(refresh.trim()) ||
              !Number.isSafeInteger(value) ||
              value < 1
            )
              return Alert.alert(
                "Enter a whole number of minutes, starting at 1.",
              );
            save({ refreshMinutes: value });
            setRefresh(String(value));
            Alert.alert("Refresh interval saved");
          }}
        />
      </Section>
      <Section
        title="Daily schedule"
        icon={Clock3}
        subtitle={o.minutes.map(human).join("  ·  ")}
      >
        <T color={c.dim}>
          Each period ends when the next begins. The island ends at midnight.
          Intervals under 60 minutes follow clock multiples. A 20-minute
          interval runs at the hour, 20 past and 40 past. Alerts stop when all
          goals are complete.
        </T>
        {Platform.OS === "android" && (
          <>
            <T size={13} color={c.dim}>
              Alarms repeat on the clock and ring until silenced or the period
              ends. The island alarm also sounds while locked. Unlock to
              minimize it or silence it here.
            </T>
            <Button
              label="Silence current alarm"
              on={() => native.silenceAlarm()}
            />
          </>
        )}
        {(["notify", "float", "dockEnabled"] as const).map((k, i) => (
          <View
            key={k}
            style={{
              gap: 10,
              padding: 12,
              backgroundColor: c.bg,
              borderRadius: 16,
            }}
          >
            <Row>
              <View style={{ flex: 1 }}>
                <T bold size={16}>
                  {
                    [
                      "1. Clearable notifications",
                      "2. Alarm notifications",
                      "3. Island only",
                    ][i]
                  }
                </T>
              </View>
              <Switch
                accessibilityLabel={
                  [
                    "Clearable notifications",
                    "Alarm notifications",
                    "Island only",
                  ][i]
                }
                trackColor={{ true: c.green, false: c.line }}
                value={o[k]}
                onValueChange={async (v) => {
                  if (k === "dockEnabled") return toggleIsland(v);
                  if (v && !(await permission()))
                    return Alert.alert(
                      "Allow notifications in Settings → Permissions",
                    );
                  save({ [k]: v });
                }}
              />
            </Row>
            <T size={13} color={c.dim}>
              {
                [
                  "Silent progress updates. Swipe to clear.",
                  "Clear the notification to silence the current alarm.",
                  "No notifications. The island expands and rings. Minimize it to silence this alarm.",
                ][i]
              }
            </T>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Field
                  label="Start · HH:mm"
                  value={times[i]}
                  set={(v) => set(times.map((x, j) => (i === j ? v : x)))}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="Every · minutes"
                  value={intervals[i]}
                  set={(v) =>
                    setIntervals(intervals.map((x, j) => (i === j ? v : x)))
                  }
                />
              </View>
            </View>
          </View>
        ))}
        <Field label="Time zone" value={zone} set={tz} />
        <Field label="Quiet hours from · HH:mm" value={from} set={setFrom} />
        <Field
          label="Until · same time disables quiet hours"
          value={until}
          set={setUntil}
        />
        <Button label="Save schedule" active on={apply} />
      </Section>
      <Section
        title="Rest days"
        icon={CalendarDays}
        subtitle="Weekly breaks and pauses"
      >
        <Row>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, n) => (
            <Button
              label={day}
              key={n}
              active={o.rest.includes(n)}
              on={() =>
                save({
                  rest: o.rest.includes(n)
                    ? o.rest.filter((i) => i !== n)
                    : [...o.rest, n],
                })
              }
            />
          ))}
        </Row>
        <Row>
          <Button
            label="Vacation"
            active={o.vacation}
            on={() => save({ vacation: !o.vacation })}
          />
          <Button
            label={o.pause > Date.now() ? "Resume" : "Pause for 1 hour"}
            on={() =>
              save({ pause: o.pause > Date.now() ? 0 : Date.now() + 3600000 })
            }
          />
        </Row>
      </Section>
      <Section
        title="Floating dock"
        icon={PanelsTopLeft}
        subtitle={
          o.dockEnabled ? human(o.minutes[2]) + " – midnight · Enabled" : "Off"
        }
      >
        <Row>
          <View style={{ flex: 1 }}>
            <T bold>
              {Platform.OS === "ios" ? "Live Activity" : "Show daily progress"}
            </T>
          </View>
          <Switch
            value={o.dockEnabled}
            trackColor={{ true: c.green, false: c.line }}
            onValueChange={toggleIsland}
          />
        </Row>
        <T color={c.dim}>
          Appears at {human(o.minutes[2])} while goals are pending. Tap the
          countdown to collapse. Turn it off here or in Daily schedule.
          Finishing every goal closes it automatically.
        </T>
        {Platform.OS === "android" && (
          <>
            <Row>
              <Button label="Preview pill" on={() => preview(false)} />
              <Button label="Preview panel" on={() => preview(true)} />
              {live && <Button active label="End preview" on={stopPreview} />}
            </Row>
            <T color={c.dim} size={13}>
              Preview uses sample progress for five minutes. Tap outside to
              minimize the panel. Your real goals are unchanged.
            </T>
            <DockEditor o={o} save={save} />
            <Row>
              <T>Vibrate</T>
              <Switch
                trackColor={{ true: c.green, false: c.line }}
                value={o.vibrate}
                onValueChange={(vibrate) => save({ vibrate })}
              />
            </Row>
          </>
        )}
      </Section>
      <Section title="Appearance" icon={Palette} subtitle="Choose your theme">
        <Row>
          {["AMOLED", "Dark", "Light", "System"].map((theme) => (
            <Button
              key={theme}
              label={theme}
              active={theme === o.theme}
              on={() => save({ theme })}
            />
          ))}
        </Row>
      </Section>
      <Cloud />
      <Section
        title="Local data"
        icon={Database}
        subtitle="Export, import or reset"
      >
        <T color={c.dim}>
          Exports contain personal practice history. API keys stay on this
          device.
        </T>
        <Row>
          {["CSV", "JSON"].map((x) => (
            <Button
              key={x}
              label={x}
              on={() => share(x === "CSV").catch((e) => Alert.alert(String(e)))}
            />
          ))}
          <Button label="Restore JSON" on={importData} />
          <Button
            label="Erase local data"
            danger
            on={() =>
              Alert.alert(
                "Erase goals, credentials and history?",
                "This cannot be undone.",
                [
                  { text: "Cancel" },
                  { text: "Erase", style: "destructive", onPress: erase },
                ],
              )
            }
          />
        </Row>
      </Section>
    </Page>
  );
}
