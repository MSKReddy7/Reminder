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
test("headless checks respect noon, selection, completed goals and midnight", async (t) => {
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
  const calls: string[] = [];
  const model = {
    accounts,
    events,
    roll: () => {},
    options: { zone, minutes: defaults, pause: 0 },
    refresh: async (id: string) => {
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
  stub("../apps/mobile/src/store", {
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
  assert.equal(calls.length, 0);
  now = noon;
  await Promise.all([task!(), task!()]);
  assert.equal(calls.length, 8);
  now += 299999;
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
  assert.equal(calls.length, 16);
  assert.equal(snapshot!.goals.filter((g) => !g.done).length, 1);
  accounts[7].enabled = false;
  now += 300000;
  await task!();
  assert.equal(calls.length, 16);
  assert.equal(snapshot!.goals.length, 7);
  assert.ok(snapshot!.goals.every((g) => g.done));
  now = noon + 12 * 3600000;
  await task!();
  assert.equal(calls.length, 16);
  now = noon + 24 * 3600000;
  await task!();
  assert.equal(calls.length, 23);
});
