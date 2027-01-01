import type { Style } from "./dockSpec";
import { useEffect, useRef, useState } from "react";
import { NativeEventEmitter, NativeModules, Platform } from "react-native";
export type DockGoal = {
  platform: string;
  name: string;
  url: string;
  done: boolean;
};
export interface ProgressData {
  goals: DockGoal[];
}
export interface DockConfig extends ProgressData {
  end: number;
  expanded?: boolean;
  preview?: boolean;
  position?: string;
  dockX?: number;
  dockY?: number;
  width?: number;
  height?: number;
  dockStyle?: Style;
  dockClock?: boolean;
  dockFullWidth?: boolean;
  expandedWidth?: number;
  opacity?: number;
  dockSpeed?: number;
  dockTheme?: string;
  dockIcons?: boolean;
}
export type CameraBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
  statusBarHeight: number;
};
export interface FloatingDockModule {
  hasPermission(): Promise<boolean>;
  requestPermission(): Promise<boolean>;
  show(config: DockConfig): Promise<void>;
  hide(): Promise<void>;
  expand(): Promise<void>;
  collapse(): Promise<void>;
  updateProgress(data: ProgressData): Promise<void>;
  setPosition(x: number, y: number): Promise<void>;
  setOpacity(opacity: number): Promise<void>;
  isVisible(): Promise<boolean>;
  getCameraBounds(): Promise<CameraBounds | null>;
  endPreview(): Promise<void>;
}
type Events = {
  dockExpanded: void;
  dockCollapsed: void;
  dockDismissed: void;
  platformClicked: string;
  refreshRequested: void;
  permissionChanged: boolean;
  positionChanged: { x: number; y: number };
};
type Handlers = { [K in keyof Events]?: (value: Events[K]) => void };
export const FloatingDock: FloatingDockModule | undefined =
  Platform.OS === "android" ? NativeModules.FloatingDock : undefined;
export function useFloatingDock(handlers: Handlers = {}) {
  const callbacks = useRef(handlers);
  callbacks.current = handlers;
  const [permitted, set] = useState(false);
  useEffect(() => {
    if (!FloatingDock) return;
    let mounted = true;
    void FloatingDock.hasPermission()
      .then((v) => {
        if (mounted) set(v);
      })
      .catch(() => {});
    const emitter = new NativeEventEmitter(NativeModules.FloatingDock);
    const names: (keyof Events)[] = [
      "dockExpanded",
      "dockCollapsed",
      "dockDismissed",
      "platformClicked",
      "refreshRequested",
      "permissionChanged",
      "positionChanged",
    ];
    const subs = names.map((name) =>
      emitter.addListener("FloatingDock." + name, (value) => {
        if (name === "permissionChanged") set(Boolean(value));
        (callbacks.current[name] as ((arg: unknown) => void) | undefined)?.(
          value,
        );
      }),
    );
    return () => {
      mounted = false;
      subs.forEach((s) => s.remove());
    };
  }, []);
  return { dock: FloatingDock, permitted };
}
