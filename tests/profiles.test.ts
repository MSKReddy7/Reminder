import { test } from "node:test";
import assert from "node:assert/strict";
import {
  autoAccounts,
  canSync,
  profileLink,
  readAccount,
} from "../packages/platform-adapters/profiles";
import { progress } from "../packages/reminder-engine";
import { type Account, zone } from "../packages/shared-types";
const now = Date.parse("2026-01-01T18:29:00Z");
const response =
  (value: unknown): typeof fetch =>
  async () =>
    new Response(JSON.stringify(value), { status: 200 });
test("Website-only accounts never request repositories or count mirror data", async () => {
  const accounts = autoAccounts(
    ["leetcode", "codechef", "hackerrank", "tuf"].map((platform) => ({
      platform,
      handle: "alice",
      name: platform,
      enabled: true,
      id: platform,
      url: "https://leetcode.com",
      rule: platform === "leetcode" ? "LeetHub" : "manual",
      repository: "alice/example",
      target: 1,
      created: now,
    })),
  );
  let calls = 0;
  for (const a of accounts) {
    assert.equal(a.repository, undefined);
    assert.equal(canSync(a), false);
    await assert.rejects(
      readAccount(a, zone, undefined, async () => {
        calls++;
        throw Error("unexpected");
      }),
      /direct activity/,
    );
  }
  assert.equal(calls, 0);
  assert.equal(profileLink(accounts[0]), "https://leetcode.com/u/alice/");
});
test("GFG verifies identity and detects only same-day increases from its own profile", async () => {
  const [a] = autoAccounts([
    {
      platform: "gfg",
      handle: "alice",
      name: "GFG",
      enabled: true,
      id: "1",
      url: "https://www.geeksforgeeks.org",
      rule: "manual",
      target: 1,
      created: now,
    },
  ]);
  const mock =
    (count: number, user = "alice"): typeof fetch =>
    async (url) => {
      assert.equal(url, "https://www.geeksforgeeks.org/profile/alice");
      return new Response(
        JSON.stringify(
          JSON.stringify({
            username: user,
            articleCount: { total_problems_solved: count },
          }),
        ),
      );
    };
  const first = await readAccount(a, zone, undefined, mock(45), now);
  assert.equal(first.events.length, 0);
  const b = { ...a, ...first.info };
  const second = await readAccount(b, zone, undefined, mock(46), now + 500);
  assert.equal(progress(b, second.events, now + 500, zone).done, true);
  assert.equal(
    (await readAccount(b, zone, undefined, mock(47), now + 60000)).events
      .length,
    0,
  );
  await assert.rejects(
    readAccount(b, zone, undefined, mock(47, "bob"), now),
    /unavailable/,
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
