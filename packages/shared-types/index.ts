export type Evidence = {
  platform: string;
  handle: string;
  id: string;
  problem: string;
  title: string;
  at: number;
  accepted: boolean;
  type: string;
  source: "api" | "manual";
  confidence: "direct" | "reported" | "indirect";
  wpm?: number;
  accuracy?: number;
  seconds?: number;
};
export type Goal = {
  platform: string;
  handle: string;
  rule: string;
  target: number;
  wpm?: number;
  accuracy?: number;
  seconds?: number;
};
export type Account = Goal & {
  repository?: string;
  profileStats?: { tests: number; day: string; baseline: number };
  publicOnly?: boolean;
  id: string;
  enabled: boolean;
  name: string;
  url: string;
  created: number;
  checked?: number;
  error?: string;
};
export type Schedule = [number, number, number];
export const defaults: Schedule = [720, 1020, 1380];
export const zone = "Asia/Kolkata";
