import test from "node:test";
import assert from "node:assert/strict";
import { githubPoll } from "../apps/mobile/src/githubPoll";

test("GitHub retry timing survives restarts and stays scoped to the profile", async (t) => {
  let now = Date.parse("2027-01-01T00:00:00Z");
  t.mock.method(Date, "now", () => now);
  const values = new Map<string, string>();
  const kv = {
    getString: (key: string) => values.get(key),
    set: (key: string, value: string) => values.set(key, value),
  };
  const fresh = () =>
    githubPoll(
      kv,
      "id",
      "owner",
      async () =>
        new Response(null, { status: 429, headers: { "Retry-After": "125" } }),
    );
  const attempt = fresh();
  await attempt.request("https://api.github.com/users/owner/events/public");
  assert.ok(attempt.limited);
  attempt.finish(false);
  now += 60000;
  assert.equal(fresh().delay, 65000);
  assert.equal(githubPoll(kv, "id", "other").delay, 0);
  now += 65000;
  assert.equal(fresh().delay, 0);
});
