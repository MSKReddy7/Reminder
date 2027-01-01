import React, { useState } from "react";
import {
  Alert,
  Dimensions,
  PixelRatio,
  Pressable,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { Row, T, Button, useColors } from "./ui";
import type { Options } from "./store";
import {
  controls,
  islandLayout,
  groups,
  keys,
  clockValues,
  timeLabel,
  type Style,
  type Key,
  type Group,
} from "./dockSpec";

function Input({
  label,
  value,
  unit,
  min,
  max,
  set,
}: {
  label: string;
  value: string | number;
  unit: string;
  min: number;
  max: number;
  set: (v: number | string) => void;
}) {
  const c = useColors();
  const [draft, edit] = useState<string | null>(null);
  const color = typeof value === "string",
    time = unit === "time";
  const formatted = time ? timeLabel(Number(value)) : String(value);
  const apply = (text: string) => {
    const v = text.trim();
    if (color) {
      if (!/^#?[0-9A-Fa-f]{6}$/.test(v)) return false;
      set("#" + v.replace("#", "").toUpperCase());
      return true;
    }
    if (time && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(v)) return false;
    if (!time && !/^-?\d+$/.test(v)) return false;
    const n = time ? +v.split(":")[0] * 60 + +v.split(":")[1] : Number(v);
    if (n < min || n > max) return false;
    set(n);
    return true;
  };
  function nudge(d: number) {
    edit(null);
    set(Math.min(max, Math.max(min, Number(value) + d)));
  }
  return (
    <Row>
      {color && (
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            backgroundColor: String(value),
            borderColor: c.line,
            borderWidth: 1,
          }}
        />
      )}
      {!color && <Button label="−" on={() => nudge(-1)} />}
      <TextInput
        accessibilityLabel={label}
        value={draft ?? formatted}
        onFocus={() => edit(formatted)}
        selectTextOnFocus
        autoCorrect={false}
        autoCapitalize="none"
        keyboardType={color || time ? "default" : "numbers-and-punctuation"}
        onChangeText={(text) => {
          edit(text);
          if (color && /^#[a-f0-9]{6}$/i.test(text)) apply(text);
        }}
        onEndEditing={({ nativeEvent: { text } }) => {
          if (text !== formatted && !apply(text))
            Alert.alert(
              label,
              color
                ? "Enter six hex digits, like #69F3C1."
                : time
                  ? "Use 24-hour HH:MM."
                  : "Enter a whole number from " + min + " to " + max + ".",
            );
          edit(null);
        }}
        style={{
          flex: 1,
          minWidth: 78,
          color: c.fg,
          backgroundColor: c.surface,
          paddingVertical: 10,
          borderRadius: 10,
          textAlign: "center",
          fontSize: 16,
          fontVariant: ["tabular-nums"],
        }}
      />
      {!color && <Button label="+" on={() => nudge(1)} />}
      {color &&
        ["#000000", "#FFFFFF", "#69F3C1", "#FFB84D"].map((v) => (
          <Pressable
            key={v}
            accessibilityRole="button"
            accessibilityLabel={v}
            onPress={() => {
              edit(null);
              set(v);
            }}
            style={{
              width: 26,
              height: 26,
              borderRadius: 13,
              backgroundColor: v,
              borderColor: c.line,
              borderWidth: 1,
            }}
          />
        ))}
    </Row>
  );
}
export default function DockEditor({
  o,
  save,
}: {
  o: Options;
  save: (p: Partial<Options>) => void;
}) {
  const c = useColors();
  const [page, choose] = useState<Group | "Values">("Pill");
  const [history, record] = useState<Partial<typeof islandLayout>[]>([]);
  useWindowDimensions();
  const size = Dimensions.get("screen");
  const width = PixelRatio.getPixelSizeForLayoutSize(size.width),
    height = PixelRatio.getPixelSizeForLayoutSize(size.height);
  const style = o.dockStyle;
  const values = clockValues(width, height, size.scale, o);
  function replace(next: Style, base: Partial<typeof islandLayout> = {}) {
    const previous = Object.fromEntries(
      (Object.keys(base) as (keyof typeof islandLayout)[]).map((k) => [k, o[k]]),
    );
    record((prev) => [...prev.slice(-24), { ...previous, dockStyle: style }]);
    save({ ...base, dockStyle: next });
  }
  function set(k: Key, v?: number | boolean | string) {
    if (style[k] === v) return;
    const next = { ...style };
    if (v === undefined) delete next[k];
    else next[k] = v;
    if (next.miniVisible === false && next.showMark === false)
      return Alert.alert("Keep the time or app icon visible.");
    if (
      next.timerVisible === false &&
      next.barVisible === false &&
      !(next.iconsVisible ?? o.dockIcons)
    )
      return Alert.alert("Keep at least one panel item visible.");
    replace(next);
  }
  return (
    <>
      <Row>
        {[...groups, "Values" as const].map((g) => (
          <Button key={g} label={g} active={page === g} on={() => choose(g)} />
        ))}
      </Row>
      <T size={13} color={c.dim}>
        Changes save on this phone. Tap a number to type, or use − and + for
        fine adjustments. Reset returns a value to automatic.
      </T>
      <Row>
        {history.length > 0 && (
          <Button
            label="Undo"
            on={() => {
              save(history[history.length - 1]);
              record((h) => h.slice(0, -1));
            }}
          />
        )}
        <Button
          label="Island preset"
          on={() => replace({ ...islandLayout.dockStyle }, islandLayout)}
        />
        <Button
          label="Reset adjustments"
          on={() =>
            Alert.alert(
              "Reset all dock adjustments?",
              "Your accounts and goals stay unchanged.",
              [
                { text: "Cancel" },
                { text: "Reset", onPress: () => replace({}) },
              ],
            )
          }
        />
      </Row>
      {page === "Values" ? (
        <>
          <T bold>Saved dock settings</T>
          <T color={c.dim} size={13}>
            Only dock preferences and screen dimensions are included. Automatic
            values adapt to the screen and camera. The overrides below are the
            exact adjustments saved for your next build.
          </T>
          <Text
            selectable
            style={{ color: c.fg, fontFamily: "monospace", fontSize: 12 }}
          >
            {JSON.stringify(
              {
                version: 1,
                width,
                height,
                density: size.scale,
                enabled: o.dockEnabled,
                position: o.position,
                clock: o.dockClock,
                base: {
                  opacity: o.opacity,
                  speed: o.dockSpeed,
                  theme: o.dockTheme,
                  icons: o.dockIcons,
                  width: o.width,
                  height: o.height,
                  expandedWidth: o.expandedWidth,
                  fullWidth: o.dockFullWidth,
                  x: o.dockX,
                  y: o.dockY,
                },
                overrides: style,
              },
              null,
              2,
            )}
          </Text>
        </>
      ) : (
        <>
          {page === "Pill" && (
            <>
              <Row>
                <View style={{ flex: 1 }}>
                  <T>Match Clock by default</T>
                </View>
                <Switch
                  value={o.dockClock}
                  onValueChange={(dockClock) => save({ dockClock })}
                />
              </Row>
              <T color={c.dim} size={13}>
                Left edge and top margin use screen pixels. Reset left edge to
                follow the camera. X moves right and Y moves down. Use a
                negative shift for the opposite direction.
              </T>
              <Row>
                {["Auto", "Left", "Center", "Right"].map((position) => (
                  <Button
                    key={position}
                    label={position}
                    active={
                      o.position === position && style.pillX === undefined
                    }
                    on={() => {
                      const next = { ...style };
                      delete next.pillX;
                      save({ position, dockStyle: next });
                    }}
                  />
                ))}
              </Row>
            </>
          )}
          {page === "Panel" && (
            <Row>
              <Button
                label="Full width"
                on={() => replace({ ...style, panelW: width, panelX: 0 })}
              />
              <Button
                label="Clock margins"
                on={() => {
                  const next = { ...style };
                  delete next.panelW;
                  delete next.panelX;
                  delete next.panelTop;
                  save({ dockStyle: next, dockClock: true });
                }}
              />
            </Row>
          )}
          {page === "Behavior" && (
            <T size={13} color={c.dim}>
              Use 24-hour time. The dock ends at midnight or completion. Set
              auto-collapse to 0 to keep it open. Outside taps can minimize the panel during preview too.
            </T>
          )}
          {page === "Motion" && (
            <T size={13} color={c.dim}>
              Slide opens downward and closes upward. Durations apply at 100%
              speed. Tap the pill to open and the countdown to close.
            </T>
          )}
          {keys
            .filter((k) => controls[k][0] === page)
            .map((k) => {
              const spec = controls[k],
                v = values[k]!,
                label = spec[1],
                unit = spec.length === 6 ? spec[5] : "px";
              const toggle = typeof v === "boolean",
                choice = spec.length === 4;
              const changed = style[k] !== undefined;
              return (
                <View
                  key={k}
                  style={{
                    gap: 7,
                    paddingTop: 10,
                    borderTopWidth: 1,
                    borderColor: c.line,
                  }}
                >
                  <Row>
                    <View style={{ flex: 1 }}>
                      <T bold size={14}>
                        {label}
                        {typeof v === "number" && unit !== "time"
                          ? " · " + unit
                          : ""}
                      </T>
                    </View>
                    {changed && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={"Reset " + label}
                        hitSlop={6}
                        onPress={() => set(k)}
                      >
                        <T color={c.green} size={13}>
                          Reset
                        </T>
                      </Pressable>
                    )}
                    {toggle && (
                      <Switch value={v} onValueChange={(n) => set(k, n)} />
                    )}
                  </Row>
                  {choice ? (
                    <Row>
                      {spec[3].map((opt) => (
                        <Button
                          key={opt}
                          label={opt}
                          active={v === opt}
                          on={() => set(k, opt)}
                        />
                      ))}
                    </Row>
                  ) : (
                    !toggle && (
                      <Input
                        label={label}
                        value={v}
                        unit={unit}
                        min={Number(spec[3])}
                        max={Number(spec[4])}
                        set={(n) => set(k, n)}
                      />
                    )
                  )}
                </View>
              );
            })}
        </>
      )}
    </>
  );
}
