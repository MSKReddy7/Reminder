import { islandDefaults } from "./dockSpec";
import {
  heatmapSite,
  blocked,
} from "../../../packages/platform-adapters/calendar";
import { create } from "zustand";
import { createMMKV } from "react-native-mmkv";
import * as SQLite from "expo-sqlite";
import * as Secure from "expo-secure-store";
import { QueryClient } from "@tanstack/react-query";
import { githubPoll } from "./githubPoll";
import { adapter, UnchangedEvents } from "../../../packages/platform-adapters";
import {
  autoAccounts,
  canSync,
  readAccount,
} from "../../../packages/platform-adapters/profiles";
import { snapshot, remote, sessionSchema, profileSeed } from "./transfer";
import { clock, progress, daysBack } from "../../../packages/reminder-engine";
import {
  defaults,
  defaultIntervals,
  zone,
  type Account,
  type Evidence,
  type Schedule,
} from "../../../packages/shared-types";
const kv = createMMKV();
export function resetGitHubPoll(id: string) {
  kv.remove("github-poll." + id);
}
const db = SQLite.openDatabaseSync("practice.db");
db.execSync(
  "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS evidence(account TEXT,id TEXT,at INTEGER,body TEXT,PRIMARY KEY(account,id)); CREATE INDEX IF NOT EXISTS recent ON evidence(at); CREATE TABLE IF NOT EXISTS archive(day TEXT PRIMARY KEY,body TEXT)",
);

export const query = new QueryClient();
export const initial = {
  zone,
  minutes: defaults,
  theme: "AMOLED",
  notify: true,
  float: true,
  intervals: defaultIntervals,
  refreshMinutes: 1,
  vibrate: true,
  quietStart: 0,
  quietEnd: 0,
  ...islandDefaults,
  rest: [] as number[],
  pause: 0,
  vacation: false,
};
export type Options = typeof initial;
type Data = { accounts: Account[]; options: Options; since: string };
type History = {
  day: string;
  zone?: string;
  results: {
    goal?: Account;
    name: string;
    id: string;
    count: number;
    status: "done" | "unknown" | "missed" | "rest";
  }[];
};
type Model = Data & {
  events: Evidence[];
  archive: History[];
  busy: string[];
  save: (changes: Partial<Data>) => void;
  remove: (id: string) => void;
  refresh: (id: string, deadline?: number) => Promise<void | "deferred">;
  record: (a: Account) => void;
  roll: () => void;
};
const load = (): Evidence[] =>
  db
    .getAllSync<{ body: string }>("SELECT body FROM evidence ORDER BY at DESC")
    .map((r) => JSON.parse(r.body));
const history = (): History[] =>
  db
    .getAllSync<{ body: string }>("SELECT body FROM archive ORDER BY day")
    .map((r) => JSON.parse(r.body));
export const resting = (day: string, o: Options) =>
  o.vacation || o.rest.includes(new Date(day + "T12:00Z").getUTCDay());
const put = (id: string, e: Evidence) =>
  db.runSync(
    "INSERT OR REPLACE INTO evidence VALUES(?,?,?,?)",
    id,
    e.id,
    e.at,
    JSON.stringify(e),
  );
const savedModel = kv.getString("model");
if (!savedModel) kv.set("permissionSetup", "pending");
export function needsPermissionSetup() {
  return kv.getString("permissionSetup") === "pending";
}
export function finishPermissionSetup() {
  kv.set("permissionSetup", "complete");
}
const data: Data = JSON.parse(savedModel ?? "null") ?? {
  accounts: [],
  options: initial,
  since: clock(Date.now(), zone).day,
};
// This date tracks completed polling passes independently of history rollover.
if (!kv.getString("pollDay")) kv.set("pollDay", data.since);
export const needsDateCheck = (day: string) => kv.getString("pollDay") !== day;
export const recordPass = (day: string) => kv.set("pollDay", day);
// Optional personal builds ship a one-time public profile import. Never include secrets.
const preset = process.env.EXPO_PUBLIC_PRACTICE_PROFILES;
if (preset && !kv.getBoolean("profilesImported")) {
  const rows = profileSeed.parse(JSON.parse(preset));
  db.withTransactionSync(() => {
    for (const { account, events } of rows) {
      const existing = data.accounts.find(
        (a) =>
          a.platform === account.platform &&
          a.handle.toLowerCase() === account.handle.toLowerCase(),
      );
      if (existing) {
        if (!existing.enabled) continue;
      } else data.accounts.push(account);
      for (const e of events)
        if (
          e.platform === account.platform &&
          e.handle === account.handle &&
          e.source === "api"
        )
          put(existing?.id ?? account.id, e);
    }
  });
  kv.set("model", JSON.stringify(data));
  kv.set("profilesImported", true);
}
data.accounts = autoAccounts(data.accounts);
if (preset && !kv.getBoolean("noonScheduleV1")) {
  data.options = {
    ...data.options,
    minutes: defaults,
    notify: true,
    float: true,
    dockEnabled: true,
  };
  kv.set("noonScheduleV1", true);
}
data.options.dockEnabled ??= data.options.float;
if (!data.options.intervals) {
  data.options.intervals = defaultIntervals;
  if (data.options.minutes.join() === "720,1080,1380") data.options.minutes = defaults;
}
kv.set("model", JSON.stringify(data));
export const useModel = create<Model>((set, get) => ({
  ...data,
  options: { ...initial, ...data.options },
  events: load(),
  archive: history(),
  busy: [],
  save(changes) {
    const { accounts, options, since } = { ...get(), ...changes };
    kv.set("model", JSON.stringify({ accounts, options, since }));
    set({ accounts, options, since });
  },
  remove(id) {
    db.runSync("DELETE FROM evidence WHERE account=?", id);
    kv.remove("github-poll." + id);
    void Secure.deleteItemAsync("key." + id);
    get().save({ accounts: get().accounts.filter((a) => a.id !== id) });
    set({ events: load() });
  },
  async refresh(id, deadline) {
    const a = get().accounts.find((a) => a.id === id);
    if (!a || !a.enabled || get().busy.includes(id) || !canSync(a)) return;
    if (heatmapSite(a.platform) && a.error === blocked) return;
    const poll =
      a.platform === "github" ? githubPoll(kv, id, a.handle + ":" + a.rule) : undefined;
    if (
      poll &&
      poll.delay > 0 &&
      Date.now() + poll.delay > (deadline ?? Date.now() + 3000)
    )
      return "deferred" as const;
    set({ busy: [...get().busy, id] });
    let patch: Partial<Account>;
    try {
      if (poll?.delay)
        await new Promise((resolve) => setTimeout(resolve, poll.delay));
      if (!get().accounts.includes(a)) return;
      const key = await Secure.getItemAsync("key." + id);
      const { events, info } = await query.fetchQuery({
        queryKey: ["recent", id],
        queryFn: () =>
          readAccount(a, get().options.zone, key ?? undefined, poll?.request),
        networkMode: "always",
        retry: false,
        staleTime: 0,
      });
      if (!get().accounts.includes(a)) return;
      db.withTransactionSync(() => {
        if (a.rule === "Daily submissions") {
          const date = clock(Date.now(), get().options.zone).day;
          if (
            a.platform !== "leetcode" ||
            date === clock(Date.now(), "UTC").day
          )
            db.runSync(
              "DELETE FROM evidence WHERE account=? AND id=?",
              id,
              "calendar." + date,
            );
        }
        if (a.platform === "monkeytype" && key)
          db.runSync(
            "DELETE FROM evidence WHERE account=? AND id LIKE 'profile.%'",
            id,
          );
        events
          .filter((e) => e.at > Date.now() - 366 * 86400000)
          .forEach((e) => {
            if (e.type === "counter")
              db.runSync(
                "INSERT OR IGNORE INTO evidence VALUES(?,?,?,?)",
                id,
                e.id,
                e.at,
                JSON.stringify(e),
              );
            else if (e.units !== 0) put(id, e);
          });
      });
      poll?.finish(!info.error);
      patch = {
        ...info,
        attempted: info.error ? Date.now() : undefined,
        checked: info.error ? a.checked : Date.now(),
        error: info.error,
      };
      reconcileHistory();
    } catch (e) {
      if (poll && e instanceof UnchangedEvents) {
        poll.finish(true);
        patch = { checked: Date.now(), attempted: undefined, error: undefined };
      } else {
        if (get().accounts.includes(a)) poll?.finish(false);
        patch = {
          attempted: Date.now(),
          error: poll?.limited
            ? "GitHub limit · retry scheduled"
            : e instanceof Error
              ? e.message
              : "API unavailable",
        };
      }
    } finally {
      set({ busy: get().busy.filter((x) => x !== id) });
    }
    get().save({
      accounts: get().accounts.map((x) => (x === a ? { ...a, ...patch } : x)),
    });
  },
  record(a) {
    const at = Date.now(),
      id = "manual." + at;
    put(a.id, {
      platform: a.platform,
      handle: a.handle,
      at,
      id,
      problem: id,
      title: a.name,
      type: "manual",
      accepted: true,
      source: "manual",
      confidence: "reported",
    });
    set({ events: load() });
  },
  roll() {
    const { options, since, accounts, events } = get(),
      now = Date.now(),
      today = clock(now, options.zone).day;
    if (since === today) return;
    db.withTransactionSync(() => {
      for (let n = 1; n <= 366; n++) {
        const day = daysBack(today, n);
        if (day < since) break;
        const samples = events.filter(
          (e) => clock(e.at, options.zone).day === day,
        );
        const results = accounts
          .filter((a) => a.enabled && clock(a.created, options.zone).day <= day)
          .map((a) => {
            const p = progress(a, samples, samples[0]?.at ?? now, options.zone);
            const known =
              a.rule === "manual" ||
              (!a.error &&
                a.checked &&
                clock(a.checked, options.zone).day === day);
            return {
              goal: a,
              name: a.name,
              id: a.id,
              count: p.count,
              status: resting(day, options)
                ? "rest"
                : p.done
                  ? "done"
                  : known
                    ? "missed"
                    : "unknown",
            };
          });
        if (results.length)
          db.runSync(
            "INSERT OR IGNORE INTO archive VALUES(?,?)",
            day,
            JSON.stringify({ day, zone: options.zone, results }),
          );
      }
      db.runSync("DELETE FROM evidence WHERE at<?", now - 366 * 86400000);
    });
    get().save({ since: today });
    set({ archive: history(), events: load() });
  },
}));
function reconcileHistory() {
  const events = load();
  const archive = history();
  const byZone = new Map<string, Map<string, Evidence[]>>();
  db.withTransactionSync(() => {
    for (const entry of archive) {
      const zone = entry.zone;
      if (
        !zone ||
        entry.results.every((r) => r.status === "rest" || r.status === "done")
      )
        continue;
      if (!byZone.has(zone)) {
        const days = new Map<string, Evidence[]>();
        for (const event of events) {
          const date = clock(event.at, zone).day;
          if (!days.has(date)) days.set(date, []);
          days.get(date)!.push(event);
        }
        byZone.set(zone, days);
      }
      const rows = byZone.get(zone)!.get(entry.day);
      if (!rows?.length) continue;
      let changed = false;
      for (const r of entry.results) {
        if (!r.goal || r.status === "rest") continue;
        const result = progress(r.goal, rows, rows[0].at, zone);
        if (result.count > r.count) {
          r.count = result.count;
          if (result.done) r.status = "done";
          changed = true;
        }
      }
      if (changed)
        db.runSync(
          "UPDATE archive SET body=? WHERE day=?",
          JSON.stringify(entry),
          entry.day,
        );
    }
  });
  useModel.setState({ events, archive });
}
export function backup() {
  const { accounts, options, since, archive } = useModel.getState();
  return {
    accounts,
    options,
    since,
    archive,
    rows: db.getAllSync<{ account: string; body: string }>(
      "SELECT account,body FROM evidence",
    ),
  };
}
export function erase() {
  void disconnect();
  const model = useModel.getState();
  for (const a of model.accounts) {
    if (a.platform === "github") kv.remove("github-poll." + a.id);
    void Secure.deleteItemAsync("key." + a.id);
  }
  db.execSync("DELETE FROM archive;DELETE FROM evidence;");
  query.clear();
  model.save({
    accounts: [],
    options: initial,
    since: clock(Date.now(), zone).day,
  });
  useModel.setState({ archive: [], events: [] });
}
import { catalog } from "../../../packages/platform-adapters";
export function restore(json: string) {
  const value = snapshot.parse(JSON.parse(json));
  const model = useModel.getState();
  if (model.busy.length || cloud())
    throw Error("Disconnect and wait for refresh before restoring");
  const ids = new Map(value.accounts.map((a) => [a.id, a]));
  if (ids.size !== value.accounts.length) throw Error("Duplicate accounts");
  db.withTransactionSync(() => {
    db.execSync("DELETE FROM archive; DELETE FROM evidence;");
    for (const d of value.archive)
      db.runSync("INSERT INTO archive VALUES(?,?)", d.day, JSON.stringify(d));
    for (const row of value.rows) {
      const a = ids.get(row.account);
      if (
        !a ||
        a.handle !== row.body.handle ||
        a.platform !== row.body.platform
      )
        throw Error("Invalid activity");
      put(a.id, row.body);
    }
  });
  for (const a of model.accounts) {
    if (a.platform === "github") kv.remove("github-poll." + a.id);
    void Secure.deleteItemAsync("key." + a.id);
  }
  query.clear();
  model.save({
    accounts: autoAccounts(value.accounts),
    options: {
      ...value.options,
      dockEnabled: false,
      notify: false,
      float: false,
    },
    since: value.since,
  });
  useModel.setState({ events: load(), archive: history() });
}
export function cloud() {
  const stored = Secure.getItem("server");
  return stored ? sessionSchema.parse(JSON.parse(stored)) : null;
}
export async function disconnect() {
  await Secure.deleteItemAsync("server");
}
export async function request(path: string, method = "GET", body?: unknown) {
  const server = cloud();
  if (!server) throw Error("Disconnected");
  const r = await fetch(server.url + path, {
    method,
    redirect: "error",
    headers: {
      Authorization: "Bearer " + server.token,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw Error("Server unavailable");
  return r.json();
}
export async function connect(url: string, token: string, register: boolean) {
  const { zone, minutes } = useModel.getState().options;
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url))
    throw Error("HTTPS required");
  if (register) {
    const r = await fetch(url + "/register", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite: token, zone, minutes }),
    });
    if (!r.ok) throw Error("Registration failed");
    token = (await r.json()).token;
  }
  await Secure.setItemAsync(
    "server",
    JSON.stringify(sessionSchema.parse({ url, token })),
  );
  try {
    await sync(register);
  } catch (e) {
    await disconnect();
    throw e;
  }
}
export async function sync(publish: boolean) {
  const session = cloud();
  if (!session) return;
  const { accounts, options } = useModel.getState();
  if (publish) {
    await request("/settings", "PUT", {
      zone: options.zone,
      minutes: options.minutes,
    });
    for (const { platform, handle, rule, target, enabled } of accounts) {
      if (["github", "codeforces", "codewars"].includes(platform))
        await request("/accounts", "PUT", {
          platform,
          handle,
          rule,
          target,
          enabled,
        });
    }
  }
  const rows = remote.parse(await request("/accounts"));
  if (session.token !== cloud()?.token) return;
  const merged = useModel.getState().accounts.slice();
  db.withTransactionSync(() => {
    for (const row of rows) {
      const platform = row.platformId;
      let a = merged.find(
        (x) => x.platform === platform && x.handle === row.handle,
      );
      if (!a) {
        a = {
          id: String(Date.now() * 100 + merged.length),
          platform,
          name: catalog[platform][0],
          url: adapter(platform).url,
          handle: row.handle,
          enabled: row.enabled,
          created: Date.now(),
          ...row.goal,
        };
        merged.push(a);
      }
      const verified = row.sync.checked ? Date.parse(row.sync.checked) : 0;
      if (verified > (a.checked ?? 0)) {
        const index = merged.indexOf(a);
        a = { ...a, checked: verified, error: row.sync.error ?? undefined };
        merged[index] = a;
      }
      for (const { evidence } of row.submissions)
        if (
          evidence.source === "api" &&
          evidence.handle === a.handle &&
          evidence.platform === platform
        )
          put(a.id, evidence);
    }
  });
  useModel.getState().save({ accounts: merged });
  reconcileHistory();
}
