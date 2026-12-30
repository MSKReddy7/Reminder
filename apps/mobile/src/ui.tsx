import React from "react";
import {
  Text,
  View,
  Pressable,
  TextInput,
  useColorScheme,
  ScrollView,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  ReduceMotion,
} from "react-native-reanimated";
import { useModel } from "./store";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  type LucideIcon,
} from "lucide-react-native";
export const mint = "#6EF3BF",
  red = "#ff8589";
export function useColors() {
  const theme = useModel((m) => m.options.theme),
    system = useColorScheme();
  const light = theme === "Light" || (theme === "System" && system === "light");
  return light
    ? {
        light,
        bg: "#F3F5F5",
        card: "#FFFFFF",
        fg: "#14191B",
        dim: "#586468",
        line: "#E4E9E9",
        surface: "#F0F4F4",
        green: "#006A50",
        tint: "#D4F6E8",
        danger: "#B82236",
      }
    : {
        light,
        bg: theme === "AMOLED" ? "#000000" : "#0A0C0F",
        card: "#121518",
        fg: "#F5F7F8",
        dim: "#A0A9B2",
        line: "#282D32",
        surface: "#1C2126",
        green: mint,
        tint: "#14352C",
        danger: red,
      };
}
type Kids = { children: React.ReactNode };
export function T({
  children,
  size = 15,
  color,
  bold = false,
  style,
  lines,
}: Kids & {
  size?: number;
  color?: string;
  bold?: boolean;
  style?: TextStyle;
  lines?: number;
}) {
  const c = useColors();
  return (
    <Text
      numberOfLines={lines}
      style={{
        color: color ?? c.fg,
        fontSize: size,
        fontWeight: bold ? "700" : "400",
        letterSpacing: size >= 25 ? -1.1 : size >= 17 ? -0.4 : 0,
        fontVariant: ["tabular-nums"],
        ...style,
      }}
    >
      {children}
    </Text>
  );
}
export function Caption({ children }: Kids) {
  const c = useColors();
  return (
    <T
      bold
      size={11}
      color={c.dim}
      style={{ letterSpacing: 1.35, textTransform: "uppercase" }}
    >
      {children}
    </T>
  );
}
export function Row({ children }: Kids) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        flexWrap: "wrap",
      }}
    >
      {children}
    </View>
  );
}
export function Reveal({
  index = 0,
  children,
  style,
}: Kids & { index?: number; style?: ViewStyle }) {
  return (
    <Animated.View
      entering={FadeInDown.duration(300)
        .delay(Math.min(index, 6) * 42)
        .withInitialValues({ transform: [{ translateY: 10 }] })
        .reduceMotion(ReduceMotion.System)}
      style={style}
    >
      {children}
    </Animated.View>
  );
}
export function Card({ children, style }: Kids & { style?: ViewStyle }) {
  const c = useColors();
  return (
    <Reveal
      style={{
        backgroundColor: c.card,
        borderRadius: 22,
        padding: 18,
        gap: 14,
        ...style,
      }}
    >
      {children}
    </Reveal>
  );
}
export function Page({ children }: Kids) {
  const c = useColors();
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        paddingHorizontal: 18,
        paddingTop: 20,
        gap: 16,
        paddingBottom: 42,
        maxWidth: 720,
        width: "100%",
        alignSelf: "center",
      }}
    >
      {children}
    </ScrollView>
  );
}
export function Tap({
  children,
  on,
  label,
  style,
  expanded,
  selected,
}: Kids & {
  on: () => void;
  label: string;
  style?: ViewStyle;
  expanded?: boolean;
  selected?: boolean;
}) {
  const scale = useSharedValue(1);
  const press = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  const move = (value: number) =>
    (scale.value = withSpring(value, {
      damping: 19,
      stiffness: 460,
      reduceMotion: ReduceMotion.System,
    }));
  return (
    <Animated.View style={press}>
      <Pressable
        onPressIn={() => move(0.966)}
        onPressOut={() => move(1)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded, selected }}
        onPress={on}
        style={({ pressed }) => [
          {
            minHeight: 44,
            justifyContent: "center",
            opacity: pressed ? 0.78 : 1,
          },
          style,
        ]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
export function IconButton({
  label,
  on,
  icon: Icon,
  active = false,
}: {
  label: string;
  on: () => void;
  icon: LucideIcon;
  active?: boolean;
}) {
  const c = useColors();
  return (
    <Tap
      label={label}
      on={on}
      style={{
        width: 44,
        alignItems: "center",
        borderRadius: 22,
        backgroundColor: active ? c.tint : c.surface,
      }}
    >
      <Icon size={19} color={active ? c.green : c.fg} strokeWidth={1.85} />
    </Tap>
  );
}
export function Button({
  label,
  on,
  active = false,
  danger = false,
}: {
  label: string;
  on: () => void;
  active?: boolean;
  danger?: boolean;
}) {
  const c = useColors();
  const link = label.endsWith("↗");
  return (
    <Tap
      label={label}
      on={on}
      style={{
        paddingHorizontal: 14,
        borderRadius: 14,
        backgroundColor: active ? mint : danger ? c.danger + "16" : c.surface,
        alignItems: "center",
      }}
    >
      <Row>
        <T bold size={14} color={danger ? c.danger : active ? "#08281D" : c.fg}>
          {link ? label.slice(0, -1).trim() : label}
        </T>
        {link && <ArrowUpRight size={16} color={active ? "#08281D" : c.fg} />}
      </Row>
    </Tap>
  );
}
export function Field({
  label,
  value,
  set,
  secure = false,
}: {
  label: string;
  value: string;
  set: (s: string) => void;
  secure?: boolean;
}) {
  const c = useColors(),
    [focus, setFocus] = React.useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T color={c.dim} size={13}>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        secureTextEntry={secure}
        autoCapitalize="none"
        autoCorrect={false}
        value={value}
        onChangeText={set}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        selectionColor={c.green}
        style={{
          backgroundColor: c.surface,
          paddingHorizontal: 14,
          paddingVertical: 11,
          borderWidth: 1,
          borderColor: focus ? c.green : "transparent",
          borderRadius: 13,
          fontSize: 16,
          color: c.fg,
        }}
      />
    </View>
  );
}
export function Section({
  title,
  subtitle,
  icon: Icon,
  children,
  initial = false,
}: Kids & {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  initial?: boolean;
}) {
  const c = useColors(),
    [open, set] = React.useState(initial);
  const Arrow = open ? ChevronUp : ChevronDown;
  return (
    <Card style={{ padding: 16 }}>
      <Tap label={title} expanded={open} on={() => set(!open)}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <View
            style={{ padding: 10, borderRadius: 13, backgroundColor: c.tint }}
          >
            <Icon size={20} color={c.green} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <T bold size={16}>
              {title}
            </T>
            <T color={c.dim} size={13}>
              {subtitle}
            </T>
          </View>
          <Arrow color={c.dim} size={19} />
        </View>
      </Tap>
      {open && (
        <Reveal
          style={{
            gap: 14,
            paddingTop: 16,
            borderTopWidth: 1,
            borderTopColor: c.line,
          }}
        >
          {children}
        </Reveal>
      )}
    </Card>
  );
}
