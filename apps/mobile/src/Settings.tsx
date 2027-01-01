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
import { clock } from "../../../packages/reminder-engine";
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
        subtitle={times[0] + " – 23:59 · Every 5 min"}
      >
        <T color={c.dim}>
          While any selected goal is pending, all selected accounts are checked
          every 5 minutes from the first start time until midnight. Android can
          delay background checks. Alerts stop when all goals are complete.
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
                      "Ongoing notification",
                      "Floating reminder",
                      "Alarm notification",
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
          Dismiss the floating reminder for 5 minutes with ×. Without overlay
          access you’ll get a notification instead. Android can show a floating
          pill over other apps with special access. Exact alarms improve timing.
          Sound and vibration follow the system channel.
        </T>
        <Row>
          <Button
            label="Test reminder"
            on={() => test().catch((e) => Alert.alert(String(e)))}
          />
          <Button label="Permissions" on={() => Linking.openSettings()} />
          {Platform.OS === "android" && (
            <>
              <Button label="Preview pill" on={() => native.preview(false)} />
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
      {Platform.OS === "android" && (
        <Section
          title="Floating reminder"
          icon={PanelsTopLeft}
          subtitle="Overlay permissions and position"
        >
          <Row>
            {["Auto", "Left", "Center", "Right"].map((x) => (
              <Button
                key={x}
                label={x}
                active={o.position === x}
                on={() => save({ position: x })}
              />
            ))}
          </Row>
          {(["width", "height", "opacity"] as const).map((k, i) => (
            <Row key={k}>
              <View style={{ flex: 1 }}>
                <T>
                  {k} · {o[k]}
                  {i === 3 ? " min" : ""}
                </T>
              </View>
              {[-1, 1].map((d) => (
                <Button
                  key={d}
                  label={d === 1 ? "+" : "−"}
                  on={() =>
                    save({
                      [k]: Math.min(
                        [320, 90, 100, 60][i],
                        Math.max(
                          [125, 42, 50, 0][i],
                          o[k] + d * [10, 4, 5, 5][i],
                        ),
                      ),
                    })
                  }
                />
              ))}
            </Row>
          ))}
          <Row>
            <T>Vibrate</T>
            <Switch
              trackColor={{ true: c.green, false: c.line }}
              value={o.vibrate}
              onValueChange={(vibrate) => save({ vibrate })}
            />
            <Button label="Alarm sound" on={() => native.settings("sound")} />
          </Row>
        </Section>
      )}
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
