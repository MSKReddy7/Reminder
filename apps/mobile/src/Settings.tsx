import {
  Clock3,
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
import { Linking, Alert, Switch, View, Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { useFloatingDock } from "./useFloatingDock";
import { clock, midnight } from "../../../packages/reminder-engine";
import { useModel, erase, backup, type Options } from "./store";
import { test, permission, native } from "./native";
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
    [zone, tz] = useState(o.zone),
    [times, set] = useState(o.minutes.map(human)),
    [from, setFrom] = useState(human(o.quietStart)),
    [until, setUntil] = useState(human(o.quietEnd)),
    [snooze, snoozes] = useState(o.snooze);
  function save(p: Partial<Options>) {
    m.save({ options: { ...useModel.getState().options, ...p } });
  }
  const [live, setLive] = useState(false);
  const full = React.useRef(false);
  const { dock, permitted } = useFloatingDock({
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
    const timeout = setTimeout(stopPreview, 60000);
    return () => clearTimeout(timeout);
  }, [live]);
  React.useEffect(() => {
    if (live) void renderPreview(full.current)?.catch(() => setLive(false));
  }, [o]);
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
          minutes[i] <= (minutes[i - 1] ?? 0),
      ) ||
      !/^([1-9]\d?,){0,2}[1-9]\d?$/.test(snooze)
    )
      return Alert.alert(
        "Enter increasing HH:mm times and up to three snooze minutes separated by commas.",
      );
    if (![from, until].every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)))
      return Alert.alert("Use HH:mm for quiet hours");
    const [quietStart, quietEnd] = [from, until].map(
      (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)),
    );
    save({
      zone,
      minutes: minutes as Options["minutes"],
      snooze,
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
      <Section
        title="Daily schedule"
        icon={Clock3}
        subtitle={"All-day checks · Every minute"}
      >
        <T color={c.dim}>
          Enabled accounts are checked one at a time each minute, even after
          completion. Android and site limits can delay checks. Clear the first
          notification anytime. Evening reminders repeat every 30 minutes. Tap
          outside the dock to collapse it. Alerts stop when all goals are
          complete.
        </T>
        {Platform.OS === "android" && (
          <Row>
            <Button
              label="Test with app closed"
              on={() =>
                Alert.alert(
                  "Test reminders with the app closed?",
                  "The app will close. Keep your phone unlocked. A test pill and alarm will appear in 30 seconds and again 5 minutes later. Your goals and schedule stay unchanged.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Start test",
                      onPress: () =>
                        native
                          .deliveryTest(true)
                          .catch((e: Error) =>
                            Alert.alert("Test unavailable", e.message),
                          ),
                    },
                  ],
                )
              }
            />
            <Button
              label="Cancel test"
              on={() =>
                native
                  .deliveryTest(false)
                  .then(() => Alert.alert("Test cancelled"))
              }
            />
          </Row>
        )}
        <Field label="Time zone" value={zone} set={tz} />
        {(["notify", "float", "alarm"] as const).map((k, i) => (
          <View key={k}>
            <Row>
              <View style={{ flex: 1 }}>
                <T bold>
                  {
                    [
                      "Clearable progress",
                      "Every 30 minutes",
                      "Alarm escalation",
                    ][i]
                  }
                </T>
              </View>
              <Switch
                trackColor={{ true: c.green, false: c.line }}
                value={o[k]}
                onValueChange={async (v) => {
                  if (v && !(await permission()))
                    return Alert.alert(
                      "Allow notifications in system settings",
                    );
                  save({ [k]: v });
                }}
              />
            </Row>
            <Field
              label="Start · HH:mm"
              value={times[i]}
              set={(v) => set(times.map((x, j) => (i === j ? v : x)))}
            />
          </View>
        ))}
        <Row>
          <T>Alarm repeat · {o.repeat ? o.repeat + " min" : "Once"}</T>
          {[0, 5, 10, 15].map((n) => (
            <Button
              key={n}
              active={o.repeat === n}
              label={n ? String(n) : "Once"}
              on={() => save({ repeat: n })}
            />
          ))}
        </Row>
        <Field label="Android snooze minutes" value={snooze} set={snoozes} />
        <Field label="Quiet hours from · HH:mm" value={from} set={setFrom} />
        <Field
          label="Until · same time disables quiet hours"
          value={until}
          set={setUntil}
        />
        <Button label="Save schedule" active on={apply} />
        <T color={c.dim}>
          Tap outside the panel to minimize it. Snooze or stop tonight from the
          alarm notification. Locked screens use notifications. Sound and
          vibration follow the system channel.
        </T>
        <Row>
          <Button
            label="Test reminder"
            on={() => test().catch((e) => Alert.alert(String(e)))}
          />
          <Button label="Permissions" on={() => Linking.openSettings()} />
          {Platform.OS === "android" && (
            <>
              <Button label="Preview card" on={() => native.preview(false)} />
              <Button
                label="Test alarm"
                on={async () => {
                  if (await permission()) native.preview(true);
                }}
              />
              <Button
                label="Overlay access"
                on={() => native.settings("overlay")}
              />
              <Button
                label="Exact alarms"
                on={() => native.settings("exact")}
              />
              <Button
                label="Diagnostics"
                on={() =>
                  native
                    .diagnostics()
                    .then((s: string) => Alert.alert("Device", s))
                }
              />
            </>
          )}
        </Row>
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
        subtitle={o.dockEnabled ? "17:00 – midnight · Enabled" : "Off"}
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
            onValueChange={async (enabled) => {
              try {
                if (
                  enabled &&
                  Platform.OS === "android" &&
                  !(await dock?.requestPermission())
                )
                  return Alert.alert(
                    "Allow display over other apps to enable the dock",
                  );
                if (!enabled) {
                  setLive(false);
                  await dock?.endPreview();
                }
                save({ dockEnabled: enabled });
              } catch (e) {
                Alert.alert(String(e));
              }
            }}
          />
        </Row>
        <T color={c.dim}>
          Appears at 5 PM while goals are pending. Tap the countdown to
          collapse. Hold it to dismiss for today. Finishing every goal closes it
          automatically.
        </T>
        {Platform.OS === "android" && (
          <>
            {!permitted && (
              <Button
                label="Allow overlay"
                on={() =>
                  dock?.requestPermission().catch((e) => Alert.alert(String(e)))
                }
              />
            )}
            <Row>
              <Button
                label={live ? "End live preview" : "Live preview"}
                active={live}
                on={() => (live ? stopPreview() : preview(false))}
              />
              <Button label="Test floating dock" on={() => preview(true)} />
            </Row>
            <T color={c.dim}>
              Preview uses sample progress for one minute. Tap the pill to
              expand it. Changes appear live.
            </T>
            <Row>
              <View style={{ flex: 1 }}>
                <T>Match Clock size and margins</T>
              </View>
              <Switch
                value={o.dockClock}
                onValueChange={(dockClock) => save({ dockClock })}
              />
            </Row>
            {!o.dockClock && (
              <Row>
                <View style={{ flex: 1 }}>
                  <T>Expand to full width</T>
                </View>
                <Switch
                  value={o.dockFullWidth}
                  onValueChange={(dockFullWidth) => save({ dockFullWidth })}
                />
              </Row>
            )}
            <T bold>Camera position</T>
            <Row>
              {["Auto", "Manual", "Left", "Center", "Right"].map((x) => (
                <Button
                  key={x}
                  label={x}
                  active={o.position === x}
                  on={() => save({ position: x })}
                />
              ))}
            </Row>
            {(
              [
                ["dockX", "X offset", 0, 1600, 10],
                ["dockY", "Y offset", 0, 2000, 10],
                ["width", "Collapsed width", 125, 320, 10],
                ["height", "Collapsed height", 42, 90, 4],
                ["expandedWidth", "Expanded width", 280, 560, 10],
                ["opacity", "Pill opacity", 50, 100, 5],
                ["dockSpeed", "Animation speed", 50, 200, 25],
              ] as const
            ).map(([k, label, min, max, step]) => {
              if (
                o.dockClock &&
                ["height", "width", "expandedWidth"].includes(k)
              )
                return null;
              if (k === "expandedWidth" && o.dockFullWidth) return null;
              if ((k === "dockX" || k === "dockY") && o.position !== "Manual")
                return null;
              return (
                <Row key={k}>
                  <View style={{ flex: 1 }}>
                    <T>
                      {label} · {o[k]}
                      {k === "opacity" || k === "dockSpeed" ? "%" : " dp"}
                    </T>
                  </View>
                  {[-1, 1].map((d) => (
                    <Button
                      key={d}
                      label={d === 1 ? "+" : "−"}
                      on={() =>
                        save({
                          [k]: Math.min(max, Math.max(min, o[k] + step * d)),
                        })
                      }
                    />
                  ))}
                </Row>
              );
            })}
            <Row>
              <View style={{ flex: 1 }}>
                <T>Dock theme</T>
              </View>
              {["Black", "Slate"].map((dockTheme) => (
                <Button
                  key={dockTheme}
                  label={dockTheme}
                  active={o.dockTheme === dockTheme}
                  on={() => save({ dockTheme })}
                />
              ))}
            </Row>
            <Row>
              <View style={{ flex: 1 }}>
                <T>Unfinished platform icons</T>
              </View>
              <Switch
                value={o.dockIcons}
                onValueChange={(dockIcons) => save({ dockIcons })}
              />
            </Row>
            <Row>
              <T>Vibrate</T>
              <Switch
                trackColor={{ true: c.green, false: c.line }}
                value={o.vibrate}
                onValueChange={(vibrate) => save({ vibrate })}
              />
              <Button label="Alarm sound" on={() => native.settings("sound")} />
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
