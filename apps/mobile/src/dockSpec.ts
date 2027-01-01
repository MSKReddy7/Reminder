import { z } from "zod";
import type { Options } from "./store";
export const groups = [
  "Pill",
  "Panel",
  "Timers",
  "Icons",
  "Bar",
  "Motion",
  "Behavior",
] as const;
export type Group = (typeof groups)[number];
type Numeric = [Group, string, number, number, number, string?];
type Choice = [Group, string, string, readonly string[]];
type Toggle = [Group, string, boolean];
type Color = [Group, string, string];
export const controls = {
  pillW: ["Pill", "Width", 398, 180, 2200],
  pillH: ["Pill", "Height", 96, 54, 420],
  pillX: ["Pill", "Left edge", 341, 0, 4000],
  pillTop: ["Pill", "Top margin", 17, 0, 4000],
  pillRadius: ["Pill", "Corner radius", 48, 0, 220],
  pillOpacity: ["Pill", "Opacity", 95, 25, 100, "%"],
  pillColor: ["Pill", "Background", "#000000"],
  showMark: ["Pill", "App icon", true],
  reverse: ["Pill", "Swap icon and time", false],
  markSize: ["Pill", "App icon size", 60, 12, 300],
  markX: ["Pill", "App icon X shift", 0, -1500, 1500],
  markY: ["Pill", "App icon Y shift", 0, -400, 400],
  cameraGap: ["Pill", "Camera clearance", 6, 0, 250],
  panelW: ["Panel", "Width", 1058, 240, 4000],
  panelH: ["Panel", "Height", 266, 90, 1800],
  panelX: ["Panel", "Left edge", 11, 0, 4000],
  panelTop: ["Panel", "Top margin", 17, 0, 4000],
  panelRadius: ["Panel", "Corner radius", 62, 0, 360],
  panelOpacity: ["Panel", "Opacity", 100, 25, 100, "%"],
  panelColor: ["Panel", "Background", "#000000"],
  outline: ["Panel", "Outline thickness", 0, 0, 25],
  outlineColor: ["Panel", "Outline color", "#43515A"],
  padding: ["Panel", "Inner side padding", 60, 0, 500],
  contentTop: ["Panel", "Top padding", 79, 0, 900],
  bottom: ["Panel", "Bottom padding", 20, 0, 400],
  miniVisible: ["Timers", "Pill countdown", true],
  miniFormat: [
    "Timers",
    "Pill format",
    "Auto",
    ["Auto", "HH:MM:SS", "HH:MM", "MM:SS"],
  ],
  miniSize: ["Timers", "Pill text size", 38, 10, 180],
  miniX: ["Timers", "Pill time X shift", 0, -1600, 1600],
  miniY: ["Timers", "Pill time Y shift", 0, -400, 400],
  miniColor: ["Timers", "Pill text", "#FFFFFF"],
  timerVisible: ["Timers", "Panel countdown", true],
  format: [
    "Timers",
    "Panel format",
    "HH:MM:SS",
    ["Auto", "HH:MM:SS", "HH:MM", "MM:SS"],
  ],
  font: ["Timers", "Typeface", "Medium", ["Regular", "Medium", "Bold", "Mono"]],
  timerSize: ["Timers", "Panel text size", 49, 10, 280],
  timerX: ["Timers", "Panel time X shift", 0, -2000, 2000],
  timerY: ["Timers", "Panel time Y shift", 0, -900, 900],
  timerColor: ["Timers", "Panel text", "#FFFFFF"],
  iconsVisible: ["Icons", "Unfinished platforms", true],
  tileSize: ["Icons", "Tile size", 84, 24, 400],
  glyphSize: ["Icons", "Symbol scale", 67, 20, 100, "%"],
  tileGap: ["Icons", "Space between tiles", 14, 0, 160],
  tileRadius: ["Icons", "Tile corners", 25, 0, 200],
  tileColor: ["Icons", "Tile background", "#23272D"],
  transparentTile: ["Icons", "Transparent tiles", false],
  brandColors: ["Icons", "Use platform colors", true],
  glyphColor: ["Icons", "Custom symbol color", "#FFFFFF"],
  iconsX: ["Icons", "Row X shift", 0, -1600, 1600],
  iconsY: ["Icons", "Row Y shift", 0, -900, 900],
  reverseIcons: ["Icons", "Reverse order", false],
  barVisible: ["Bar", "Show progress", true],
  thickness: ["Bar", "Thickness", 11, 2, 90],
  barWidth: ["Bar", "Width", 938, 30, 4000],
  barX: ["Bar", "X shift", 0, -2000, 2000],
  barY: ["Bar", "Y shift", 0, -900, 900],
  barRound: ["Bar", "Rounded ends", true],
  fillColor: ["Bar", "Completed", "#69F3C1"],
  trackColor: ["Bar", "Remaining", "#313538"],
  speed: ["Motion", "Overall speed", 100, 50, 200, "%"],
  openMs: ["Motion", "Expand", 640, 0, 2000, "ms"],
  closeMs: ["Motion", "Collapse", 520, 0, 2000, "ms"],
  inMs: ["Motion", "Appear", 220, 0, 2000, "ms"],
  outMs: ["Motion", "Disappear", 175, 0, 2000, "ms"],
  iconsMs: ["Motion", "Icon fade", 230, 0, 2000, "ms"],
  stagger: ["Motion", "Icon stagger", 30, 0, 300, "ms"],
  progressMs: ["Motion", "Progress change", 480, 0, 3000, "ms"],
  blurPx: ["Motion", "Transition blur", 22, 0, 70],
  easing: ["Motion", "Transition", "Slide", ["Slide", "Clock", "Smooth", "Linear"]],
  pulse: ["Motion", "Pulse on progress", true],
  start: ["Behavior", "Start time", 1020, 0, 1439, "time"],
  collapseSec: ["Behavior", "Auto-collapse", 30, 0, 600, "sec"],
  outside: ["Behavior", "Collapse on outside touch", true],
  openFirst: ["Behavior", "Start expanded", false],
  alarmExpand: ["Behavior", "Expand with alarm", true],
  launch: ["Behavior", "Open platform on tap", true],
  holdDismiss: ["Behavior", "Hold time to dismiss", true],
} as const satisfies Record<string, Numeric | Choice | Toggle | Color>;
export type Key = keyof typeof controls;
export type Style = Partial<Record<Key, number | string | boolean>>;
export const keys = Object.keys(controls) as Key[];
export const styleSchema = z.object(
  Object.fromEntries(
    keys.map((key) => {
      const field: Numeric | Choice | Toggle | Color = controls[key];
      const value = field[2];
      const rule =
        typeof value === "boolean"
          ? z.boolean()
          : typeof value === "number"
            ? z.int().min(Number(field[3])).max(Number(field[4]))
            : field.length === 4
              ? z.enum(field[3])
              : z.string().regex(/^#[0-9a-fA-F]{6}$/);
      return [key, rule.optional()];
    }),
  ),
) as z.ZodType<Style>;
export const islandPreset = styleSchema.parse({
  miniFormat: "MM:SS",
  panelW: 1039,
  panelRadius: 70,
  panelTop: 25,
  padding: 61,
  contentTop: 84,
  panelH: 500,
  openMs: 100,
  closeMs: 100,
  inMs: 300,
  outMs: 300,
  iconsMs: 300,
  speed: 50,
  pillW: 365,
  pillH: 89,
  stagger: 300,
  blurPx: 70,
  easing: "Smooth",
  reverse: false,
  font: "Medium",
  timerColor: "#FFFFFF",
  holdDismiss: false,
  miniSize: 34,
  miniX: 10,
});
export const islandLayout = {
  position: "Center",
  dockClock: true,
  opacity: 90,
  dockSpeed: 200,
  dockTheme: "Black",
  dockIcons: true,
  width: 125,
  height: 42,
  expandedWidth: 420,
  dockFullWidth: true,
  dockX: 100,
  dockY: 3,
  dockStyle: islandPreset,
};
export const islandDefaults = { dockEnabled: true, ...islandLayout };
export const timeLabel = (min: number) =>
  [Math.floor(min / 60), min % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
export function clockValues(
  width: number,
  height: number,
  density: number,
  o: Options,
): Style {
  const edge = Math.min(width, height, 1440);
  const px = (v: number) => Math.round((v * edge) / 576);
  const dp = (v: number) => Math.round(v * density);
  const w = Number(o.dockStyle.pillW ?? (o.dockClock ? px(212) : dp(o.width))),
    h = Number(o.dockStyle.pillH ?? (o.dockClock ? px(51) : dp(o.height)));
  const wide = Number(
    o.dockStyle.panelW ??
      (o.dockClock
        ? width - 2 * px(6)
        : o.dockFullWidth
          ? width
          : Math.min(width - dp(16), dp(o.expandedWidth))),
  );
  const top = o.position === "Manual" ? dp(o.dockY) : o.dockClock ? px(9) : 0;
  const bg = o.dockTheme === "Slate" ? "#131D2A" : "#000000";
  return {
    ...Object.fromEntries(keys.map((k) => [k, controls[k][2]])),
    pillW: w,
    pillH: h,
    pillX:
      o.position === "Left"
        ? dp(8)
        : o.position === "Right"
          ? width - w - dp(8)
          : o.position === "Manual"
            ? dp(o.dockX)
            : Math.floor(width / 2) - Math.floor(w / 2),
    pillTop: top,
    pillRadius: Math.floor(h / 2),
    pillOpacity: o.opacity,
    markSize: Math.min(Math.floor((h * 2) / 3), px(32)),
    cameraGap: Math.floor(dp(5) / 2),
    panelW: wide,
    panelH: px(142),
    panelX: Math.floor(width / 2) - Math.floor(wide / 2),
    panelTop: top,
    panelRadius: px(33),
    padding: px(32),
    miniSize: px(20),
    timerSize: px(26),
    tileSize: dp(34),
    tileRadius: dp(10),
    tileGap: 2 * dp(3),
    barWidth: wide - 2 * Number(o.dockStyle.padding ?? px(32)),
    iconsVisible: o.dockIcons,
    speed: o.dockSpeed,
    pillColor: bg,
    panelColor: bg,
    blurPx: dp(9),
    ...o.dockStyle,
  };
}
