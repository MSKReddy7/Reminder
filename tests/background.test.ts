import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  zone,
  type Account,
  type Evidence,
} from "../packages/shared-types";
function stub(name: string, exports: unknown) {
  const filename = require.resolve(name);
  require.cache[filename] = {
    id: filename,
    filename,
    loaded: true,
    exports,
  } as NodeJS.Module;
}
test("headless checks rest completed goals and recheck once on dates in either direction", async (t) => {
  const noon = Date.parse("2027-01-01T06:30:00Z");
  let now = noon - 1;
  t.mock.method(Date, "now", () => now);
  const accounts: Account[] = [
    "github",
    "leetcode",
    "codechef",
    "codeforces",
    "hackerrank",
    "gfg",
    "tuf",
    "monkeytype",
  ].map((platform) => ({
    platform,
    id: platform,
    created: noon,
    url: "",
    handle: "user",
    name: platform,
    enabled: true,
    rule: "any",
    target: 1,
  }));
  const events: Evidence[] = [];
  let active = 0,
    maxActive = 0;
  const calls: string[] = [];
  const model = {
    accounts,
    events,
    roll: () => {},
    options: { zone, minutes: defaults, pause: 0, refreshMinutes: 1 },
    refresh: async (
      id: string,
      deadline?: number,
    ): Promise<void | "deferred"> => {
      maxActive = Math.max(maxActive, ++active);
      await Promise.resolve();
      active--;
      calls.push(id);
      accounts.find((a) => a.id === id)!.checked = now;
    },
  };
  let task: () => Promise<void>;
  let snapshot: { goals: { done: boolean }[] };
  stub("react-native", {
    Platform: { OS: "android" },
    AppRegistry: {
      registerHeadlessTask: (name: string, provider: () => Function) => {
        assert.equal(name, "PracticeCheck");
        task = () => provider()({ force: false });
      },
    },
  });
  stub("expo-task-manager", { defineTask: () => {} });
  stub("expo-background-task", {});
  stub("expo-notifications", {});
  let pollDay = "2027-01-01";
  stub("../apps/mobile/src/store", {
    needsDateCheck: (day: string) => day !== pollDay,
    recordPass: (day: string) => {
      pollDay = day;
    },
    useModel: { getState: () => model },
    resting: () => false,
    cloud: () => false,
  });
  stub("../apps/mobile/src/native", {
    schedule: async (payload: string) => {
      snapshot = JSON.parse(payload);
    },
  });
  require("../apps/mobile/src/background");
  await task!();
  assert.deepEqual(
    calls,
    accounts.map((a) => a.id),
  );
  assert.equal(maxActive, 1);
  calls.length = 0;
  now = noon;
  await Promise.all([task!(), task!()]);
  assert.equal(calls.length, 8);
  now += 59999;
  await task!();
  assert.equal(calls.length, 8);
  now++;
  for (const a of accounts.slice(0, 7))
    events.push({
      platform: a.platform,
      handle: a.handle,
      id: a.id,
      at: now,
      accepted: true,
      type: "submission",
      source: "api",
      title: "test",
      problem: "test",
      confidence: "direct",
    });
  await task!();
  assert.deepEqual(calls.slice(8), ["monkeytype"]);
  assert.equal(snapshot!.goals.filter((g) => !g.done).length, 1);
  accounts[7].enabled = false;
  now += 60000;
  await task!();
  assert.equal(calls.length, 9);
  assert.equal(snapshot!.goals.length, 7);
  assert.ok(snapshot!.goals.every((g) => g.done));
  now = noon + 2 * 3600000;
  await task!();
  assert.equal(calls.length, 9);
  now = noon + 24 * 3600000;
  await task!();
  assert.equal(calls.length, 16);
  assert.equal(pollDay, "2027-01-02");
  now = noon + 60000;
  await task!();
  assert.equal(calls.length, 23);
  assert.ok(snapshot!.goals.every((g) => g.done));
  now = noon;
  await task!();
  assert.equal(calls.length, 23);
  assert.ok(snapshot!.goals.every((g) => g.done));
  now = noon - 24 * 3600000;
  await task!();
  assert.equal(calls.length, 30);
  assert.equal(pollDay, "2026-12-31");
  assert.ok(snapshot!.goals.every((g) => !g.done));
  // A provider failure cannot prevent subsequent accounts from running.
  now += 60000;
  const original = model.refresh;
  model.refresh = async (id) => {
    if (id === "leetcode") throw new Error("offline");
    await original(id);
  };
  await task!();
  assert.deepEqual(
    calls.slice(30),
    accounts.filter((a) => a.enabled && a.id !== "leetcode").map((a) => a.id),
  );
  now += 60000;
  const order: string[] = [];
  let retryDeadline: number | undefined;
  model.refresh = async (id, deadline) => {
    order.push(id);
    if (id === "github" && !deadline) return "deferred";
    if (deadline) retryDeadline = deadline;
    await original(id);
  };
  await task!();
  assert.equal(retryDeadline, now + 55000);
  assert.deepEqual(order, [
    ...accounts.filter((a) => a.enabled).map((a) => a.id),
    "github",
  ]);
  model.options.refreshMinutes = 5;
  model.refresh = original;
  calls.length = 0;
  now = noon - 24 * 3600000 + 4 * 60000;
  await task!();
  assert.equal(calls.length, 0);
  now += 60000;
  await task!();
  assert.equal(calls.length, 7);
});
