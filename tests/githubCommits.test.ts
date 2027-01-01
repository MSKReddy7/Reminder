import { test } from "node:test";
import assert from "node:assert/strict";
import {
  autoAccounts,
  readAccount,
} from "../packages/platform-adapters/profiles";
import { progress } from "../packages/reminder-engine";
import type { Account } from "../packages/shared-types";

const zone = "Asia/Kolkata",
  now = Date.parse("2027-01-02T01:00:00+05:30");
const account: Account = {
  id: "1",
  name: "GitHub",
  platform: "github",
  handle: "alice",
  url: "https://github.com",
  rule: "Commits",
  target: 2,
  enabled: true,
  created: now,
};
const entry = (n: number, time = now - 1000, login = "alice") => ({
  sha: n.toString(16).padStart(40, "0"),
  author: { login },
  commit: {
    author: { date: new Date(time).toISOString() },
    message: "Subject\nDetails",
  },
});
const repo = {
  full_name: "alice/first",
  pushed_at: "2027-01-01T19:20:00Z",
  default_branch: "main",
};
test("partial scans retain evidence and resume with the first unfinished repo", async () => {
  const calls: string[] = [];
  let limited = true;
  const request: typeof fetch = async (input) => {
    const path = new URL(String(input)).pathname;
    if (path.startsWith("/users/"))
      return Response.json([repo, { ...repo, full_name: "alice/next" }]);
    calls.push(path);
    if (path.includes("/first/")) return Response.json([entry(1)]);
    if (limited) return new Response(null, { status: 429 });
    return Response.json([entry(2)]);
  };
  const first = await readAccount(account, zone, undefined, request, now);
  assert.match(first.info.error!, /partial/);
  limited = false;
  const second = await readAccount(
    { ...account, ...first.info },
    zone,
    undefined,
    request,
    now + 60000,
  );
  assert.equal(calls.length, 3);
  assert.equal(second.info.error, undefined);
  assert.equal(
    progress(account, [...first.events, ...second.events], now, zone).count,
    2,
  );
});
test("discovers owner repositories, checks local author dates, and counts a SHA only once", async () => {
  const calls: string[] = [];
  const request: typeof fetch = async (input, init) => {
    const u = new URL(String(input));
    calls.push(u.pathname);
    assert.equal(u.origin, "https://api.github.com");
    assert.equal(
      new Headers(init?.headers).get("Authorization"),
      "Bearer test",
    );
    if (u.pathname.startsWith("/users/")) {
      assert.equal(u.searchParams.get("type"), "owner");
      return Response.json([
        repo,
        repo,
        { full_name: "alice/second" },
        { full_name: "alice/private", private: true },
      ]);
    }
    assert.equal(u.searchParams.get("author"), "alice");
    assert.equal(u.searchParams.get("since"), "2027-01-01T18:30:00.000Z");
    assert.equal(u.searchParams.get("until"), "2027-01-02T18:29:59.999Z");
    return Response.json(
      u.pathname.includes("first")
        ? [
            entry(1, now - 3600000),
            entry(2, now - 3600001),
            entry(3, now, "someone"),
            entry(4, now + 1000),
          ]
        : [entry(1), entry(5)],
    );
  };
  const { events, info } = await readAccount(
    account,
    zone,
    "test",
    request,
    now,
  );
  assert.equal(calls.length, 3);
  assert.equal(info.commitScan?.total, 2);
  assert.equal(events.length, 2);
  assert.equal(events[0].title, "alice/first · 0000000 · Subject");
  const old = { ...events[0], type: "PushEvent", id: "old", problem: "old" };
  assert.equal(progress(account, [old, ...events], now, zone).count, 2);
  assert.equal(
    progress({ ...account, rule: "any" }, events, now, zone).count,
    0,
  );
  assert.equal(
    autoAccounts([{ ...account, rule: "PushEvent" }])[0].rule,
    "Commits",
  );
  assert.equal(autoAccounts([{ ...account, rule: "any" }])[0].rule, "Commits");
  assert.equal(
    autoAccounts([{ ...account, rule: "IssuesEvent" }])[0].rule,
    "IssuesEvent",
  );
  await readAccount({ ...account, ...info }, zone, "test", request, now + 1000);
  assert.equal(calls.length, 5);
});
test("paginates repository and commit pages and handles empty repositories", async () => {
  let calls = 0;
  const request: typeof fetch = async (input) => {
    calls++;
    const u = new URL(String(input));
    const first = u.searchParams.get("page") === "1";
    if (u.pathname.startsWith("/users/"))
      return Response.json(
        first ? Array(100).fill(repo) : [{ full_name: "alice/empty" }],
      );
    if (u.pathname.includes("empty"))
      return Response.json(
        { message: "Git Repository is empty." },
        { status: 409 },
      );
    return Response.json(
      first ? Array.from({ length: 100 }, (_, i) => entry(i)) : [entry(101)],
    );
  };
  const result = await readAccount(account, zone, undefined, request, now);
  assert.equal(calls, 5);
  assert.equal(result.events.length, 101);
});
test("a changed push or new date triggers another scan, failures are not zero activity", async () => {
  let pushed = repo.pushed_at,
    scans = 0;
  const request: typeof fetch = async (input) => {
    if (String(input).includes("/users/"))
      return Response.json([{ ...repo, pushed_at: pushed }]);
    scans++;
    return Response.json([]);
  };
  const { info } = await readAccount(account, zone, undefined, request, now);
  await readAccount(
    { ...account, ...info },
    zone,
    undefined,
    request,
    now + 60000,
  );
  assert.equal(scans, 1);
  pushed = new Date(now).toISOString();
  await readAccount(
    { ...account, ...info },
    zone,
    undefined,
    request,
    now + 60000,
  );
  assert.equal(scans, 2);
  pushed = repo.pushed_at;
  await readAccount(
    { ...account, ...info },
    zone,
    undefined,
    request,
    now + 86400000,
  );
  assert.equal(scans, 3);
  await assert.rejects(
    readAccount(
      account,
      zone,
      undefined,
      async () => new Response(null, { status: 429 }),
      now,
    ),
    /rate limited/,
  );
  await assert.rejects(
    readAccount(
      account,
      zone,
      undefined,
      async () => Response.json([{ full_name: "../secret" }]),
      now,
    ),
    /Invalid repository/,
  );
});
