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
      getString: (k: string) => prefs.get(k),
      set: (k: string, v: string) => prefs.set(k, v),
    }),
  });
  install("expo-secure-store", {
    getItem: () => null,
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
        rule: "PushEvent",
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
  assert.equal(useModel.getState().options.alarm, false);
  db.close();
});
