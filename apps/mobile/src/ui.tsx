import React from "react";
import {
  Text,
  View,
  Pressable,
  TextInput,
  useColorScheme,
  ScrollView,
  type TextStyle,
} from "react-native";
import Svg, { Circle } from "react-native-svg";
import Animated, {
  FadeInDown,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useModel } from "./store";
export const mint = "#72f7bd",
  amber = "#ffbd61",
  red = "#ff727e";
export function useColors() {
  const theme = useModel((m) => m.options.theme),
    system = useColorScheme();
  const light = theme === "Light" || (theme === "System" && system === "light");
  return light
    ? {
        bg: "#f2f5f4",
        card: "#fff",
        fg: "#10211d",
        dim: "#50605c",
        line: "#dfe7e3",
        green: "#006744",
        warn: "#994900",
      }
    : {
        bg: theme === "AMOLED" ? "#000" : "#0d1114",
        card: "#16191d",
        fg: "#f5f7f8",
        dim: "#a2abb6",
        line: "#282e34",
        green: mint,
        warn: amber,
      };
}
export function T({
  children,
  size = 15,
  color,
  bold = false,
  style,
}: {
  children: React.ReactNode;
  size?: number;
  color?: string;
  bold?: boolean;
  style?: TextStyle;
}) {
  const c = useColors();
  return (
    <Text
      style={{
        color: color ?? c.fg,
        fontSize: size,
        fontWeight: bold ? "700" : "400",
        fontVariant: ["tabular-nums"],
        ...style,
      }}
    >
      {children}
    </Text>
  );
}
type Kids = { children: React.ReactNode };
export function Row({ children }: Kids) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        flexWrap: "wrap",
      }}
    >
      {children}
    </View>
  );
}
export function Card({ children }: Kids) {
  const c = useColors();
  return (
    <Animated.View
      entering={FadeInDown.duration(230)}
      style={{
        backgroundColor: c.card,
        borderRadius: 22,
        padding: 18,
        gap: 12,
      }}
    >
      {children}
    </Animated.View>
  );
}
export function Page({ children }: Kids) {
  const c = useColors();
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        padding: 18,
        gap: 14,
        paddingBottom: 60,
        maxWidth: 680,
        width: "100%",
        alignSelf: "center",
      }}
    >
      {children}
    </ScrollView>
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
  return (
    <Pressable
      accessibilityRole="button"
      onPress={on}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: "center",
        paddingHorizontal: 15,
        borderRadius: 14,
        opacity: pressed ? 0.65 : 1,
        backgroundColor: active ? mint : c.line,
      })}
    >
      <T bold size={14} color={danger ? red : active ? "#05251c" : c.fg}>
        {label}
      </T>
    </Pressable>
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
  const c = useColors();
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
        style={{
          backgroundColor: c.line,
          padding: 13,
          borderRadius: 13,
          fontSize: 16,
          color: c.fg,
        }}
      />
    </View>
  );
}
const Arc = Animated.createAnimatedComponent(Circle);
export function Ring({ percent }: { percent: number }) {
  const value = useSharedValue(0),
    c = useColors();
  React.useEffect(() => {
    value.value = withTiming(percent, { duration: 600 });
  }, [percent]);
  const props = useAnimatedProps(() => ({
    strokeDashoffset: Math.PI * 108 * (1 - value.value / 100),
  }));
  return (
    <View
      accessible
      accessibilityLabel={percent + " percent complete"}
      style={{
        width: 126,
        height: 126,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <Svg width={126} height={126} style={{ position: "absolute" }}>
        <Circle
          cx={63}
          cy={63}
          r={54}
          stroke={c.line}
          strokeWidth={10}
          fill="none"
        />
        <Arc
          cx={63}
          cy={63}
          r={54}
          fill="none"
          stroke={c.green}
          strokeWidth={10}
          strokeLinecap="round"
          rotation={-90}
          origin="63,63"
          strokeDasharray={[Math.PI * 108, Math.PI * 108]}
          animatedProps={props}
        />
      </Svg>
      <T bold size={30}>
        {percent}%
      </T>
      <T color={c.dim} size={12}>
        TODAY
      </T>
    </View>
  );
}
