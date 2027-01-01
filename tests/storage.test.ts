import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { adapter } from "../packages/platform-adapters";
import type { Account } from "../packages/shared-types";
function install(name: string, exports: unknown) {
  const path = require.resolve(name);
  require.cache[path] = {
    id: path,
    filename: path,
    loaded: true,
    exports,
  } as NodeJS.Module;
}
test("offline SQLite history, delayed rollover, backup rollback and erasure", async (t) => {
  const db = new DatabaseSync(":memory:");
  const prefs = new Map<string, string>();
  install("react-native-mmkv", {
    createMMKV: () => ({
      remove: (k: string) => prefs.delete(k),
      getString: (k: string) => prefs.get(k),
      set: (k: string, v: string) => prefs.set(k, v),
    }),
  });
  install("expo-secure-store", {
    getItem: () => null,
    getItemAsync: async () => null,
    deleteItemAsync: async () => {},
  });
  install("expo-sqlite", {
    openDatabaseSync: () => ({
      execSync: (sql: string) => db.exec(sql),
      runSync: (sql: string, ...args: string[]) => db.prepare(sql).run(...args),
      getAllSync: (sql: string) => db.prepare(sql).all(),
      withTransactionSync: (fn: () => void) => {
        db.exec("BEGIN");
        try {
          fn();
          db.exec("COMMIT");
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      },
    }),
  });
  const now = Date.parse("2026-10-20T18:29:59Z");
  const time = t.mock.method(Date, "now", () => now);
  const { useModel, restore, backup, erase } =
    require("../apps/mobile/src/store") as typeof import("../apps/mobile/src/store");
  const {
    needsPermissionSetup,
    finishPermissionSetup,
  } = require("../apps/mobile/src/store");
  assert.ok(needsPermissionSetup());
  finishPermissionSetup();
  assert.equal(needsPermissionSetup(), false);
  const a: Account = {
    id: "1",
    platform: "spoj",
    name: "SPOJ",
    handle: "Local",
    target: 1,
    rule: "manual",
    enabled: true,
    url: adapter("spoj").url,
    created: now,
  };
  useModel.getState().save({
    accounts: [
      a,
      {
        ...a,
        id: "3",
        platform: "tuf",
        rule: "Daily submissions",
        name: "TakeUForward",
        url: adapter("tuf").url,
      },
      {
        ...a,
        id: "2",
        platform: "github",
        rule: "IssuesEvent",
        name: "GitHub",
        url: adapter("github").url,
        error: "Offline",
      },
    ],
  });
  useModel.getState().record(a);
  time.mock.mockImplementation(() => now + 86400000 + 1000);
  useModel.getState().roll();
  useModel.getState().roll();
  assert.deepEqual(
    useModel.getState().archive.map((d) => d.results.map((r) => r.status)),
    [
      ["done", "unknown", "unknown"],
      ["missed", "unknown", "unknown"],
    ],
  );
  const saved = backup();
  assert.throws(() =>
    restore(
      JSON.stringify({
        ...saved,
        rows: [{ ...saved.rows[0], account: "999" }],
      }),
    ),
  );
  assert.equal(backup().rows.length, 1);
  erase();
  assert.equal(backup().rows.length, 0);
  restore(JSON.stringify(saved));
  assert.equal(backup().rows.length, 1);
  assert.equal(useModel.getState().archive.length, 2);
  assert.equal(useModel.getState().options.dockEnabled, false);
  assert.equal(useModel.getState().options.float, false);
  assert.equal(useModel.getState().options.notify, false);
  assert.deepEqual(useModel.getState().options.minutes, [720, 1050, 1380]);
  assert.deepEqual(useModel.getState().options.intervals, [60, 60, 10]);
  // The mobile store must not replace good evidence or show a false limit on a cached poll.
  let at = now + 86400000 + 1000;
  time.mock.mockImplementation(() => at);
  let calls = 0,
    validator = "";
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      calls++;
      validator = new Headers(init.headers).get("If-None-Match") ?? "";
      if (calls === 1)
        return Response.json(
          [
            {
              id: "42",
              type: "IssuesEvent",
              created_at: new Date(at).toISOString(),
              repo: { name: "a/b" },
            },
          ],
          { headers: { ETag: 'W/"v1"', "X-Poll-Interval": "60" } },
        );
      if (calls === 3)
        return new Response(null, {
          status: 403,
          headers: {
            "x-ratelimit-remaining": "0",
            "x-ratelimit-reset": String(Math.floor(at / 1000) + 180),
            date: new Date(at).toUTCString(),
          },
        });
      return new Response(null, { status: 304 });
    },
  );
  const refresh = () => useModel.getState().refresh("2");
  const gh = () => useModel.getState().accounts.find((a) => a.id === "2")!;
  await refresh();
  assert.equal(gh().error, undefined);
  assert.equal(gh().checked, at);
  at += 30000;
  await refresh();
  assert.equal(calls, 1);
  assert.equal(gh().error, undefined);
  at += 30000;
  await refresh();
  assert.equal(validator, 'W/"v1"');
  assert.equal(gh().checked, at);
  assert.ok(
    useModel
      .getState()
      .events.some((e) => e.id === "42" || e.id.endsWith("42")),
  );
  at += 60000;
  await refresh();
  assert.match(gh().error!, /retry scheduled/);
  at += 120000;
  await refresh();
  assert.equal(calls, 3);
  at += 61000;
  await refresh();
  assert.equal(calls, 4);
  assert.equal(gh().error, undefined);
  assert.equal(gh().checked, at);
  db.close();
});
