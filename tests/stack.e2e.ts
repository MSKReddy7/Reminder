import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
test(
  "Compose API and worker verify a public GitHub account",
  { timeout: 150000 },
  async () => {
    const url = "http://127.0.0.1:3000";
    let token = "";
    async function call(path: string, method = "GET", body?: unknown) {
      const r = await fetch(url + path, {
        method,
        headers: {
          ...(token ? { Authorization: "Bearer " + token } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(8000),
      });
      assert.equal(r.status, 200, path + " returned " + r.status);
      return r.json();
    }
    assert.equal((await call("/health")).ok, true);
    token = (
      await call("/register", "POST", {
        zone: "Asia/Kolkata",
        minutes: [720, 1020, 1380],
        invite: process.env.INVITE_SECRET,
      })
    ).token;
    try {
      const { id } = await call("/accounts", "PUT", {
        platform: "github",
        handle: "octocat",
        rule: "IssuesEvent",
        target: 1,
        enabled: true,
      });
      assert.ok(id);
      for (let i = 0; i < 25; i++) {
        const [a] = await call("/accounts");
        if (a.sync.checked) {
          assert.ok(a.days.length);
          assert.equal(a.sync.error, null);
          return;
        }
        if (a.sync.error) throw Error("Worker reported " + a.sync.error);
        await delay(5000);
      }
      assert.fail("No verification result in 125 seconds");
    } finally {
      await call("/me", "DELETE");
    }
  },
);
