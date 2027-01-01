import { parseHeatmap } from "../packages/platform-adapters/calendar";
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
const account = (platform: string) =>
  autoAccounts([
    {
      platform,
      handle: "alice",
      name: platform,
      enabled: true,
      id: platform,
      url: "https://leetcode.com",
      rule: platform === "leetcode" ? "LeetHub" : "Profile only",
      repository: "alice/example",
      target: 1,
      created: now,
    },
  ])[0];
test("LeetCode calendar uses the account, UTC year and aggregate counts without crediting old commits", async () => {
  const a = account("leetcode");
  assert.equal(a.repository, undefined);
  assert.equal(profileLink(a), "https://leetcode.com/u/alice/");
  const result = await readAccount(
    a,
    zone,
    undefined,
    async (url, options) => {
      assert.equal(url, "https://leetcode.com/graphql/");
      assert.deepEqual(JSON.parse(String(options?.body)).variables, {
        username: "alice",
        year: 2026,
      });
      return response({
        data: {
          matchedUser: {
            userCalendar: {
              submissionCalendar: JSON.stringify({
                [Date.UTC(2026, 0, 1) / 1000]: 3,
              }),
              streak: 1,
              totalActiveDays: 1,
            },
          },
        },
      })(url);
    },
    now,
  );
  assert.equal(result.events[0].accepted, false);
  assert.equal(
    progress(
      a,
      [
        ...result.events,
        ...result.events,
        { ...result.events[0], type: "LeetHub" },
      ],
      now,
      zone,
    ).count,
    3,
  );
  assert.equal(progress(a, result.events, now + 60000, zone).count, 0);
  await assert.rejects(
    readAccount(a, zone, undefined, response({ errors: [{}] }), now),
  );
});
test("GFG accepts a successful empty month and validates date and count", async () => {
  const a = account("gfg");
  const read = (result: unknown) =>
    readAccount(
      a,
      zone,
      undefined,
      response({ status: "success", count: 1, result }),
      now,
    );
  const r = await read({ "2026-01-01": 2 });
  assert.equal(progress(a, r.events, now, zone).count, 2);
  await assert.rejects(read({ "2026-02-31": 1 }));
  await assert.rejects(read({ "2026-01-01": -1 }));
  assert.deepEqual(
    (
      await readAccount(
        a,
        zone,
        undefined,
        response({ status: "success", count: 0, result: {} }),
        now,
      )
    ).events,
    [],
  );
});
test("HackerRank supports date strings and epoch seconds and rejects invalid responses", async () => {
  const a = account("hackerrank");
  for (const data of [
    { model: { "2026-01-01": 2 } },
    { [Date.UTC(2026, 0, 1) / 1000]: 2 },
  ]) {
    const result = await readAccount(a, zone, undefined, response(data), now);
    assert.equal(progress(a, result.events, now, zone).count, 2);
  }
  await assert.rejects(
    readAccount(a, zone, undefined, response({ message: "offline" }), now),
  );
});
test("Fetch both heatmaps directly, verify profile identity, normalize dates and reject incomplete pages", async () => {
  for (const [platform, url, html, count] of [
    [
      "codechef",
      "https://www.codechef.com/users/alice",
      '<link href="https://www.codechef.com/users/alice"/> userDailySubmissionsStats = [{"date":"2026-1-1","value":1}];',
      1,
    ],
    [
      "codechef",
      "https://www.codechef.com/users/alice",
      '<link href="https://www.codechef.com/users/alice"/> userDailySubmissionsStats = {"2026-01-01":3};',
      3,
    ],
    [
      "tuf",
      "https://takeuforward.org/profile/alice",
      '<meta property="profile:username" content="alice"/><div aria-label="01-01-2026: 4 submissions"></div>',
      4,
    ],
  ] as const) {
    const a = autoAccounts([
      { ...account(platform), rule: "Saved heatmap" },
    ])[0];
    assert.equal(canSync(a), true);
    assert.equal(a.rule, "Daily submissions");
    const result = await readAccount(
      a,
      zone,
      undefined,
      async (u) => {
        assert.equal(u, url);
        return new Response(html);
      },
      now,
    );
    assert.equal(progress(a, result.events, now, zone).count, count);
    assert.throws(() =>
      parseHeatmap(a, html.replace("alice", "bob"), zone, now),
    );
    assert.throws(() =>
      parseHeatmap(a, "<title>Just a moment</title>", zone, now),
    );
    if (platform === "tuf") {
      assert.throws(() =>
        parseHeatmap(a, html.replace("01-01", "02-01"), zone, now),
      );
      assert.equal(
        parseHeatmap(
          a,
          html.replace("4 submissions", "0 submissions"),
          zone,
          now,
        )[0].units,
        0,
      );
    }
  }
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
