import { test } from "node:test";
import assert from "node:assert/strict";
import {
  leetHub,
  profileLink,
  readAccount,
  repoValid,
} from "../packages/platform-adapters/profiles";
import { progress } from "../packages/reminder-engine";
import { type Account, zone } from "../packages/shared-types";
const now = Date.parse("2026-01-01T18:29:00Z");
const response =
  (value: unknown): typeof fetch =>
  async () =>
    new Response(JSON.stringify(value), { status: 200 });
test("LeetHub ignores README, other authors and topic edits, associates the timed commit with its problem", async () => {
  const commit = (message: string, n: string, login = "Owner") => ({
    author: { login },
    sha: n.repeat(40),
    commit: { message, committer: { date: new Date(now).toISOString() } },
  });
  const time = "Time: 3 ms (100%), Space: 10 MB (74%) - LeetHub";
  const data = [
    commit("Add 1234-example to topics.", "1"),
    commit(time, "2"),
    commit("Create readme : 1234-example", "3"),
    commit(time, "4", "other"),
    commit("plain update", "5"),
  ];
  const events = await leetHub("alice", "owner/solutions", response(data));
  assert.equal(events.length, 1);
  assert.equal(events[0].problem, "1234-example");
  assert.equal(events[0].confidence, "indirect");
  const goal = {
    handle: "alice",
    platform: "leetcode",
    target: 1,
    rule: "LeetHub",
  };
  assert.ok(progress(goal, events, now, zone).done);
  assert.equal(progress(goal, events, now + 60000, zone).count, 0);
  assert.equal(repoValid("user/.."), false);
  assert.equal(repoValid("https://attacker.test/repo"), false);
  assert.equal(
    profileLink({ ...goal, url: "https://leetcode.com" }),
    "https://leetcode.com/u/alice/",
  );
});
test("Monkeytype public count is a baseline, only same-day increases count without an ApeKey", async () => {
  const a: Account = {
    handle: "alice",
    platform: "monkeytype",
    name: "Monkeytype",
    enabled: true,
    id: "1",
    url: "https://monkeytype.com",
    rule: "tests",
    target: 1,
    created: now,
  };
  const mock = (completedTests: number) =>
    response({ data: { name: "alice", typingStats: { completedTests } } });
  const first = await readAccount(a, zone, undefined, mock(500), now);
  assert.equal(first.events.length, 0);
  const b = { ...a, ...first.info };
  const second = await readAccount(b, zone, undefined, mock(502), now + 1000);
  assert.equal(progress(b, second.events, now + 1000, zone).count, 2);
  const reset = await readAccount(b, zone, undefined, mock(505), now + 60000);
  assert.equal(reset.events.length, 0);
  assert.equal(
    (await readAccount({ ...b, wpm: 100 }, zone, undefined, mock(503), now))
      .events.length,
    0,
  );
});
