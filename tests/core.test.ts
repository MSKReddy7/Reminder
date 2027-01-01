import test from "node:test";
import assert from "node:assert/strict";
import {
  clock,
  checkSlot,
  midnight,
  progress,
  stage,
  streak,
} from "../packages/reminder-engine";
import { adapter, catalog } from "../packages/platform-adapters";
import { zone } from "../packages/shared-types";
const now = Date.parse("2026-01-02T18:29:59Z");
const goal = {
  platform: "codeforces",
  handle: "tester",
  target: 1,
  rule: "accepted",
};
const e = {
  ...goal,
  id: "2",
  title: "A",
  problem: "1A",
  accepted: true,
  at: now,
  source: "api" as const,
  confidence: "direct" as const,
  type: "submission",
};
test("simulated local day, escalation and early or late completion", () => {
  for (const [m, level, poll] of [
    [0, 0, 0],
    [719, 0, 0],
    [720, 1, 5],
    [1079, 1, 5],
    [1080, 2, 5],
    [1379, 2, 5],
    [1380, 3, 5],
    [1439, 3, 5],
    [1440, 0, 0],
  ]) {
    const time = clock(Date.parse("2026-01-01T18:30:00Z") + m * 60000, zone);
    assert.equal(stage(time.minute, 1).level, level);
    assert.equal(stage(time.minute, 1).poll, poll);
    assert.equal(stage(time.minute, 0).level, 0);
    assert.equal(stage(time.minute, 0).poll, 0);
  }
  const noon = Date.parse("2026-01-02T06:30:00Z");
  assert.equal(checkSlot(noon - 1, zone, 720), 0);
  assert.equal(checkSlot(noon + 299999, zone, 720), noon);
  assert.equal(checkSlot(noon + 300000, zone, 720), noon + 300000);
  assert.equal(checkSlot(noon + 12 * 3600000, zone, 720), 0);
  assert.equal(stage(700, 1, [600, 800, 900]).level, 1);
});
test("midnight and accepted repeat, duplicates, future and yesterday excluded", () => {
  const items = [
    e,
    e,
    { ...e, id: "3" },
    { ...e, id: "4", at: now - 86400000 },
    { ...e, id: "5", at: now + 500 },
    { ...e, id: "6", accepted: false },
  ];
  assert.equal(progress(goal, items, now, zone).count, 2);
  assert.equal(progress({ ...goal, rule: "any" }, items, now, zone).count, 3);
  assert.equal(
    progress({ ...goal, rule: "unique" }, items, now, zone).count,
    1,
  );
  assert.equal(progress(goal, items, now + 1000, zone).count, 0);
  assert.equal(midnight(now, zone), now + 1000);
});
test("23 and 25 hour local dates", () => {
  for (const [s, hours] of [
    ["2026-03-08T05:00:00Z", 23],
    ["2026-11-01T04:00:00Z", 25],
  ] as const) {
    const start = Date.parse(s);
    assert.equal(midnight(start, "America/New_York") - start, 3600000 * hours);
  }
});
test("rest and unknown do not break streaks", () =>
  assert.deepEqual(
    streak(["done", "unknown", "rest", "done", "missed", "done"]),
    { current: 1, best: 2 },
  ));
function mock(body: unknown, status = 200): typeof fetch {
  return async () => new Response(JSON.stringify(body), { status });
}
test("provider errors are not empty histories", async () => {
  for (const [status, msg] of [
    [401, "Authentication"],
    [470, "Authentication"],
    [429, "Rate limited"],
    [404, "Invalid username"],
    [503, "API unavailable"],
  ] as const)
    await assert.rejects(
      adapter("github", mock({}, status)).recent("a"),
      new RegExp(msg),
    );
  await assert.rejects(
    adapter("github", async () => {
      throw Error();
    }).recent("x"),
    /Offline/,
  );
  await assert.rejects(
    adapter("monkeytype", mock({})).recent("x"),
    /Authentication/,
  );
  await assert.rejects(adapter("leetcode", mock({})).recent("x"), /calendar/);
  assert.equal(Object.keys(catalog).length, 18);
});
test("Codeforces normalization", async () => {
  const rows = await adapter(
    "codeforces",
    mock({
      result: [
        {
          id: 1,
          verdict: "OK",
          problem: { contestId: 100, index: "B", name: "B" },
          creationTimeSeconds: now / 1000,
        },
      ],
    }),
  ).recent("tester");
  assert.equal(rows[0].problem, "100/B");
  assert.ok(progress(goal, rows, now, zone).done);
});
test("Monkeytype thresholds and public event selection", async () => {
  const rows = await adapter("monkeytype", async (url) =>
    String(url).endsWith("/last")
      ? mock({ data: { name: "tester" } })(url)
      : mock({
          data: [
            { _id: "t", timestamp: now, wpm: 80, acc: 99, testDuration: 60 },
          ],
        })(url),
  ).recent("tester", "test");
  const typing = {
    ...goal,
    platform: "monkeytype",
    rule: "tests",
    wpm: 80,
    accuracy: 97,
    seconds: 60,
  };
  assert.ok(progress(typing, rows, now, zone).done);
  assert.ok(!progress({ ...typing, wpm: 81 }, rows, now, zone).done);
  const events = await adapter(
    "github",
    mock([
      { id: "1", type: "PushEvent", created_at: new Date(now).toISOString() },
    ]),
  ).recent("tester");
  assert.ok(
    progress(
      { ...goal, platform: "github", rule: "PushEvent" },
      events,
      now,
      zone,
    ).done,
  );
  assert.ok(
    !progress(
      { ...goal, platform: "github", rule: "IssuesEvent" },
      events,
      now,
      zone,
    ).done,
  );
});
import { quiet } from "../packages/reminder-engine";
test("quiet hours support wrapping midnight and a disabled interval", () => {
  assert.equal(quiet(0, 1320, 420), true);
  assert.equal(quiet(420, 1320, 420), false);
  assert.equal(quiet(1320, 1320, 420), true);
  assert.equal(quiet(600, 600, 600), false);
  assert.equal(quiet(800, 720, 900), true);
});
test("GitHub follows full recent pages only, up to three", async () => {
  let calls = 0;
  const api = adapter("github", async (url) => {
    calls++;
    if (calls > 1) assert.ok(String(url).endsWith("&page=" + calls));
    return mock(
      Array.from({ length: 100 }, (_, i) => ({
        id: String(100 * calls + i),
        type: "PushEvent",
        created_at: new Date().toISOString(),
        repo: { name: "owner/example" },
      })),
    )(url);
  });
  const events = await api.recent("owner");
  assert.equal(calls, 3);
  assert.equal(events.length, 300);
});
test("A wrong Monkeytype account cannot credit a typing goal", async () => {
  await assert.rejects(
    adapter("monkeytype", mock({ data: { name: "bob" } })).recent(
      "alice",
      "dummy",
    ),
    /username/,
  );
});
