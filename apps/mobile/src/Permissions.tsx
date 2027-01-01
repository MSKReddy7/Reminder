import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, Platform, View } from "react-native";
import * as Notifications from "expo-notifications";
import {
  AlarmClock,
  BatteryCharging,
  Bell,
  ChevronRight,
  Layers,
  PanelTop,
  ShieldCheck,
} from "lucide-react-native";
import { native } from "./native";
import { nextPermission } from "./permissionSteps";
import {
  Card,
  Page,
  Button,
  Caption,
  Row,
  Section,
  T,
  Tap,
  useColors,
} from "./ui";

const android = Platform.OS === "android";
const api = Number(Platform.Version);
const items = [
  {
    key: "notifications",
    title: "Notifications",
    icon: Bell,
    hint: android
      ? "Reminders, alarm sound and vibration."
      : "Daily reminders and alerts.",
  },
  {
    key: "exact",
    title: "Alarms & reminders",
    icon: AlarmClock,
    hint: "Schedule alarms at the selected times.",
  },
  {
    key: "overlay",
    title: "Display over other apps",
    icon: Layers,
    hint: "Show the floating island outside the app.",
  },
  {
    key: "accessibility",
    title: "Island accessibility",
    icon: PanelTop,
    hint: "Select Remainder island for taps above the status bar. It only draws the island and does not read the screen or perform gestures.",
  },
  {
    key: "battery",
    title: "Battery exemption",
    icon: BatteryCharging,
    hint: "Find The Remainder in battery optimization. Exemption can reduce delays and use more power.",
  },
] as const;
type Access = (typeof items)[number]["key"];
type Status = Partial<Record<Access, boolean>>;
const visible = items.filter(({ key }) => {
  if (key === "notifications") return true;
  if (!android) return false;
  if (key === "exact") return api >= 31;
  return key === "battery" || api >= 26;
});

export default function Permissions({ onFinish }: { onFinish?: () => void }) {
  const [skipped, setSkipped] = useState<Access[]>([]);
  const [opening, setOpening] = useState(false);
  const c = useColors();
  const [status, setStatus] = useState<Status>();
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++seq.current;
    try {
      const result: Status = android
        ? await native.permissionStatus()
        : {
            notifications: (await Notifications.getPermissionsAsync()).granted,
          };
      if (seq.current === id) setStatus(result);
    } catch {
      if (seq.current === id) setStatus({});
    }
  }, []);
  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      seq.current++;
      sub.remove();
    };
  }, [refresh]);

  async function open(key?: Access) {
    if (opening) return;
    setOpening(true);
    try {
      if (key === "notifications" && !status?.notifications) {
        const current = await Notifications.getPermissionsAsync();
        if (
          !current.granted &&
          current.canAskAgain &&
          (!android || api >= 33)
        ) {
          if (android) {
            await Notifications.setNotificationChannelAsync("progress", {
              name: "Daily progress",
              importance: Notifications.AndroidImportance.LOW,
            });
          }
          await Notifications.requestPermissionsAsync();
          await refresh();
          return;
        }
      }
      if (android && key) await native.settings(key);
      else await Linking.openSettings();
    } catch {
      Alert.alert(
        "Could not open settings",
        "Open The Remainder in your phone’s app settings.",
      );
    } finally {
      setOpening(false);
    }
  }

  const next = nextPermission(
    visible.map((item) => item.key),
    status,
    skipped,
  );
  const step = visible.find((item) => item.key === next);
  useEffect(() => {
    if (onFinish && status && !step) onFinish();
  }, [onFinish, status, step]);
  if (onFinish) {
    const Icon = step?.icon ?? ShieldCheck;
    return (
      <Page>
        <Caption>The Remainder</Caption>
        <T bold size={30}>
          Permissions
        </T>
        <T color={c.dim}>
          Choose what to allow. You can change these choices later in Settings →
          Permissions.
        </T>
        {step ? (
          <Card>
            <Row>
              <Icon size={25} color={c.green} />
              <Caption>{`Step ${visible.indexOf(step) + 1} of ${visible.length}`}</Caption>
              {(next === "battery" || next === "accessibility") && (
                <Caption>Optional</Caption>
              )}
            </Row>
            <T bold size={22}>
              {step.title}
            </T>
            <T color={c.dim}>{step.hint}</T>
            {next !== "notifications" && (
              <T color={c.dim} size={13}>
                Return here after choosing in Android Settings. Enabled
                permissions are skipped automatically.
              </T>
            )}
            <Button
              active
              label={
                next === "notifications"
                  ? "Allow notifications"
                  : "Open settings"
              }
              on={() => open(step.key)}
            />
            <Button
              label="Skip this step"
              on={() => setSkipped((prev) => [...prev, step.key])}
            />
          </Card>
        ) : (
          <T color={c.dim}>Checking permissions…</T>
        )}
        <Button label="Set up later" on={onFinish} />
      </Page>
    );
  }
  const enabled = visible.filter(({ key }) => status?.[key]).length;
  const subtitle = !status
    ? "Checking access…"
    : visible.some(({ key }) => status[key] === undefined)
      ? "Tap to review access"
      : android
        ? `${enabled} of ${visible.length} enabled`
        : enabled
          ? "Notifications allowed"
          : "Notifications off";
  return (
    <Section title="Permissions" icon={ShieldCheck} subtitle={subtitle}>
      {visible.map(({ key, title, icon: Icon, hint }) => {
        const allowed = status?.[key];
        const state =
          allowed === undefined
            ? status
              ? "Check"
              : "…"
            : allowed
              ? "On"
              : "Off";
        return (
          <View key={key} style={{ gap: 12 }}>
            {key === "accessibility" && <Caption>Optional</Caption>}
            <Tap label={`${title}, ${state}. ${hint}`} on={() => open(key)}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
              >
                <Icon color={allowed ? c.green : c.dim} size={19} />
                <View style={{ flex: 1, gap: 4 }}>
                  <T bold size={15}>
                    {title}
                  </T>
                  <T color={c.dim} size={13}>
                    {hint}
                  </T>
                </View>
                <View
                  style={{
                    backgroundColor: allowed ? c.tint : c.surface,
                    borderRadius: 10,
                    paddingVertical: 4,
                    paddingHorizontal: 9,
                  }}
                >
                  <T bold color={allowed ? c.green : c.dim} size={12}>
                    {state}
                  </T>
                </View>
                <ChevronRight size={16} color={c.dim} />
              </View>
            </Tap>
            <View style={{ height: 1, backgroundColor: c.line }} />
          </View>
        );
      })}
      <Row>
        <Button label="App settings" on={() => open()} />
        <Button label="Refresh" on={refresh} />
      </Row>
    </Section>
  );
}
