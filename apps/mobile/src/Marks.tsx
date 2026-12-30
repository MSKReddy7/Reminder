import React from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import {
  ChefHat,
  CodeXml,
  Github,
  Keyboard,
  ChartNoAxesColumn,
  Hexagon,
  Glasses,
  Braces,
  Terminal,
  ChevronsUp,
  Code,
  Slash,
} from "lucide-react-native";
import { T, useColors } from "./ui";
export function Brand() {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Svg width={30} height={30} viewBox="0 0 32 32">
        <Path
          d="M16 3a13 13 0 1 0 13 13 M11 13l4 4-4 4 M18 21h4"
          stroke={c.green}
          fill="none"
          strokeWidth={3.1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path d="M26 3a3 3 0 1 0 .01 0" fill={c.green} />
      </Svg>
      <T bold size={20} style={{ letterSpacing: -0.7 }}>
        The Remainder
      </T>
    </View>
  );
}
export function Mark({ id, done = false }: { id: string; done?: boolean }) {
  const c = useColors(),
    color = done ? c.green : c.fg;
  const Icon =
    (
      {
        github: Github,
        codeforces: ChartNoAxesColumn,
        codechef: ChefHat,
        monkeytype: Keyboard,
        hackerrank: Hexagon,
        gfg: Glasses,
        tuf: ChevronsUp,
        atcoder: Braces,
        codewars: Code,
        code360: Slash,
        spoj: Terminal,
      } as Record<string, typeof CodeXml>
    )[id] ?? CodeXml;
  return (
    <View
      style={{
        width: 42,
        height: 42,
        borderRadius: 13,
        backgroundColor: done ? c.tint : c.surface,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      {id === "leetcode" ? (
        <Svg width={25} height={25} viewBox="0 0 24 24">
          <Path
            d="M15 2L5 12Q3 14 5 16L10 21Q12 23 15 21L18 18 M8 9Q12 5 16 9L19 12 M11 15H22"
            strokeWidth={2.4}
            stroke={color}
            fill="none"
            strokeLinecap="round"
          />
        </Svg>
      ) : (
        <Icon
          size={23}
          strokeWidth={id === "codeforces" ? 3.6 : 1.85}
          color={color}
        />
      )}
      {id === "hackerrank" && (
        <T bold size={11} color={color} style={{ position: "absolute" }}>
          H
        </T>
      )}
    </View>
  );
}
