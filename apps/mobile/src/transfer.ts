import { defaultIntervals } from "../../../packages/shared-types";
import { styleSchema } from "./dockSpec";
import { z } from "zod";
import { adapter, catalog, rules } from "../../../packages/platform-adapters";
import { clock } from "../../../packages/reminder-engine";
const day = z.string().regex(/^\d{4}-\d\d-\d\d$/);
const str = z.string().max(512);
const timestamp = z.int().min(0).max(8640000000000000);
const goal = z.object({
  platform: str,
  handle: str,
  rule: str,
  target: z.int().min(1).max(500),
  enabled: z.boolean(),
});
const account = goal
  .extend({
    id: z.string().regex(/^\d{1,18}$/),
    url: z.string().regex(/^https:\/\/[a-z0-9.-]+(?:\/[^\s]*)?$/i),
    name: str,
    created: timestamp,
    repository: z
      .string()
      .regex(/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/)
      .optional(),
    profileStats: z
      .object({
        tests: z.int().nonnegative(),
        day,
        baseline: z.int().nonnegative(),
      })
      .optional(),
    publicOnly: z.boolean().optional(),
    wpm: z.number().optional(),
    accuracy: z.number().optional(),
    seconds: z.number().optional(),
  })
  .refine(
    (a) =>
      Object.hasOwn(catalog, a.platform) &&
      (rules(a.platform).includes(a.rule) ||
        (a.platform === "github" && ["any", "PushEvent"].includes(a.rule)) ||
        (["Daily submissions", "Saved heatmap"].includes(
          rules(a.platform)[0],
        ) &&
          (["Saved heatmap", "Profile only", "manual", "Solved count"].includes(
            a.rule,
          ) ||
            (a.platform === "leetcode" && a.rule === "LeetHub")))) &&
      (a.platform === "custom" || adapter(a.platform).url === a.url),
  );
const event = z.object({
  repository: str.optional(),
  platform: str,
  handle: str,
  id: str,
  problem: str,
  title: str,
  at: timestamp,
  accepted: z.boolean(),
  type: str,
  source: z.enum(["api", "manual", "file"]),
  day: day.optional(),
  units: z.int().nonnegative().optional(),
  confidence: z.enum(["direct", "reported", "indirect"]),
  wpm: z.number().optional(),
  accuracy: z.number().optional(),
  seconds: z.number().optional(),
});
const minute = z.int().min(0).max(1439);
const interval = z.int().min(1).max(1440);
export const profileSeed = z.array(
  z.object({
    account: account.and(z.object({ checked: timestamp.optional() })),
    events: z.array(event),
  }),
);
const options = z.object({
  zone: str.refine((s) => {
    try {
      return !!s && !!clock(Date.now(), s);
    } catch {
      return false;
    }
  }),
  minutes: z
    .tuple([minute, minute, minute])
    .refine(([a, b, c]) => a < b && b < c),
  theme: str,
  notify: z.boolean(),
  float: z.boolean(),
  refreshMinutes: z.int().positive().default(1),
  intervals: z.tuple([interval, interval, interval]).default(defaultIntervals),
  vibrate: z.boolean(),
  quietStart: z.int().min(0).max(1439).default(0),
  quietEnd: z.int().min(0).max(1439).default(0),
  dockEnabled: z.boolean().default(false),
  dockX: z.int().min(0).max(1600).default(100),
  dockY: z.int().min(0).max(2000).default(0),
  dockSpeed: z.int().min(50).max(200).default(100),
  dockStyle: styleSchema.default({}),
  dockClock: z.boolean().default(true),
  dockFullWidth: z.boolean().default(true),
  expandedWidth: z.int().min(280).max(560).default(380),
  dockTheme: str.default("Black"),
  dockIcons: z.boolean().default(true),
  width: z.int().min(125).max(320),
  height: z.int().min(42).max(90),
  position: str,
  opacity: z.int().min(50).max(100),
  rest: z.array(z.int().min(0).max(6)),
  pause: timestamp,
  vacation: z.boolean(),
});
export const snapshot = z.object({
  accounts: z.array(account).max(300),
  options,
  since: day,
  archive: z.array(
    z.object({
      day,
      zone: options.shape.zone.optional(),
      results: z.array(
        z.object({
          goal: account.optional(),
          name: str,
          id: str,
          count: z.int(),
          status: z.enum(["done", "unknown", "missed", "rest"]),
        }),
      ),
    }),
  ),
  rows: z.array(
    z.object({
      account: str,
      body: z.string().transform((s) => event.parse(JSON.parse(s))),
    }),
  ),
});
export const remote = z.array(
  z.object({
    id: z.uuid(),
    platformId: z.enum(["github", "codeforces", "codewars"]),
    handle: str,
    enabled: z.boolean(),
    goal: z.object({ rule: str, target: z.int().min(1).max(500) }),
    sync: z.object({
      checked: z.string().datetime().nullable(),
      error: str.nullable(),
    }),
    submissions: z.array(z.object({ evidence: event })),
  }),
);
export const sessionSchema = z.object({
  url: z.string().regex(/^https:\/\/[a-z0-9.-]+(:\d+)?$/i),
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
