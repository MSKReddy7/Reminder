import test from "node:test";
import assert from "node:assert/strict";
import {
  readAccount,
  autoAccounts,
} from "../packages/platform-adapters/profiles";
import { progress } from "../packages/reminder-engine";
import type { Account } from "../packages/shared-types";
const zone = "Asia/Kolkata",
  now = Date.parse("2027-01-02T01:00:00+05:30");
const account: Account = {
  id: "1",
  platform: "github",
  name: "GitHub",
  handle: "alice",
  target: 1,
  rule: "Commits",
  created: now,
  enabled: true,
  url: "https://github.com",
};
const repo = (full_name: string, at = now) => ({
  full_name,
  pushed_at: new Date(at).toISOString(),
});
const commit = (id: number, login: string | null = "ALICE", at = now) => ({
  sha: id.toString(16).padStart(40, "0"),
  author: login ? { login } : null,
  commit: {
    author: { date: new Date(at).toISOString() },
    message: "Subject\nBody",
  },
});

test("token scan skips stale repos and stops on the first qualifying collaborator commit", async () => {
  let calls = 0;
  const { events, info } = await readAccount(
    account,
    zone,
    "test",
    async (input, init) => {
      calls++;
      const url = new URL(String(input)),
        headers = new Headers(init?.headers);
      assert.equal(headers.get("authorization"), "Bearer test");
      assert.equal(headers.get("X-GitHub-Api-Version"), "2022-11-28");
      if (calls === 1) {
        assert.equal(url.pathname, "/user/repos");
        assert.equal(
          url.searchParams.get("affiliation"),
          "owner,collaborator,organization_member",
        );
        assert.equal(url.searchParams.get("visibility"), "all");
        assert.equal(url.searchParams.get("sort"), "pushed");
        assert.equal(url.searchParams.get("direction"), "desc");
        return Response.json([
          repo("alice/old", now - 3600001),
          { full_name: "alice/missing" },
          { ...repo("org/private"), private: true },
          ...Array(97).fill(repo("alice/unneeded")),
        ]);
      }
      assert.equal(url.pathname, "/repos/org/private/commits");
      assert.equal(url.searchParams.get("author"), "alice");
      assert.equal(url.searchParams.get("since"), "2027-01-01T18:30:00.000Z");
      assert.equal(url.searchParams.get("until"), "2027-01-02T18:30:00.000Z");
      return Response.json([
        commit(1, null),
        commit(2, "bob"),
        commit(3, "alice", now - 3600001),
        commit(4, "alice", now - 3600000),
        commit(5),
      ]);
    },
    now,
  );
  assert.equal(calls, 2);
  assert.equal(events.length, 1);
  assert.equal(events[0].problem, commit(4).sha);
  assert.equal(events[0].title, "org/private · 0000000 · Subject");
  assert.equal(info.commitScan?.checked, 3);
  assert.equal(info.commitScan?.total, 100);
});
test("public fallback paginates past inactive repositories, skipping 404 and 409", async () => {
  let calls = 0;
  const { events } = await readAccount(
    account,
    zone,
    undefined,
    async (input, init) => {
      calls++;
      assert.equal(new Headers(init?.headers).has("authorization"), false);
      const url = new URL(String(input));
      if (url.pathname === "/users/alice/repos")
        return Response.json(
          url.searchParams.get("page") === "1"
            ? Array(100).fill(repo("alice/old", now - 4000000))
            : [repo("alice/gone"), repo("alice/empty"), repo("alice/new")],
        );
      if (calls === 3 || calls === 4)
        return new Response(null, { status: calls === 3 ? 404 : 409 });
      return Response.json([commit(1)]);
    },
    now,
  );
  assert.equal(calls, 5);
  assert.equal(events.length, 1);
});
test("higher targets count unique commits, never old push events", async () => {
  const goal = { ...account, target: 2 };
  let calls = 0;
  const { events } = await readAccount(
    goal,
    zone,
    "test",
    async () => {
      calls++;
      return Response.json(
        calls === 1
          ? [repo("org/a"), repo("org/b"), repo("org/c")]
          : calls === 2
            ? [commit(1)]
            : [commit(1), commit(2)],
      );
    },
    now,
  );
  assert.equal(calls, 3);
  assert.equal(
    progress(
      goal,
      [
        ...events,
        { ...events[0], id: "old", problem: "old", type: "PushEvent" },
      ],
      now,
      zone,
    ).count,
    2,
  );
  assert.equal(autoAccounts([{ ...goal, rule: "any" }])[0].rule, "Commits");
});
test("limited and invalid token scans report errors rather than missing activity", async () => {
  for (const status of [401, 429])
    await assert.rejects(
      readAccount(
        account,
        zone,
        "test",
        async () => new Response(null, { status }),
        now,
      ),
      /token|limited/,
    );
  await assert.rejects(
    readAccount(
      account,
      zone,
      "test",
      async () => Response.json([repo("../unexpected")]),
      now,
    ),
    /Invalid repository/,
  );
});
