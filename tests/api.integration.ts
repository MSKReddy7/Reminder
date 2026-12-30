import { test } from "node:test";
import assert from "node:assert/strict";
import { api, check, db } from "../apps/server/src/api";
import { randomBytes } from "node:crypto";
test("authenticated enrollment, two devices, isolation, polling, rollback on outage, erasure", async () => {
  const invite = randomBytes(32).toString("hex"),
    server = api(invite);
  const register = async () => ({
    authorization:
      "Bearer " +
      (
        await server.inject({
          method: "POST",
          url: "/register",
          payload: { invite, zone: "Asia/Kolkata", minutes: [720, 1020, 1380] },
        })
      ).json().token,
  });
  const headers = await register(),
    other = await register();
  try {
    assert.equal((await server.inject("/accounts")).statusCode, 401);
    const payload = {
      platform: "codeforces",
      handle: "test",
      target: 1,
      rule: "accepted",
      enabled: true,
    };
    assert.equal(
      (
        await server.inject({
          method: "PUT",
          url: "/accounts",
          headers,
          payload: { ...payload, target: 0 },
        })
      ).statusCode,
      400,
    );
    const { id } = (
      await server.inject({ method: "PUT", url: "/accounts", headers, payload })
    ).json();
    assert.ok(id);
    const e = {
      ...payload,
      id: "1",
      problem: "P",
      title: "Example",
      type: "submission",
      accepted: true,
      at: Date.now(),
      source: "api" as const,
      confidence: "direct" as const,
    };
    await check(id, async () => [{ ...e, accepted: false }]);
    await check(id, async () => [e, e]);
    await check(id, async () => [e]);
    await assert.rejects(
      check(id, async () => {
        throw Error("API unavailable");
      }),
    );
    const second = (
      await server.inject({ method: "POST", url: "/devices", headers })
    ).json();
    const accounts = (
      await server.inject({
        url: "/accounts",
        headers: { authorization: "Bearer " + second.token },
      })
    ).json();
    assert.equal(accounts[0].submissions.length, 1);
    assert.equal(accounts[0].days[0].status, "completed");
    assert.equal(accounts[0].sync.error, "API unavailable");
    assert.deepEqual(
      (await server.inject({ url: "/accounts", headers: other })).json(),
      [],
    );
  } finally {
    for (const h of [headers, other])
      assert.equal(
        (await server.inject({ method: "DELETE", url: "/me", headers: h }))
          .statusCode,
        200,
      );
    assert.equal(
      (await server.inject({ url: "/accounts", headers })).statusCode,
      401,
    );
    await server.close();
    await db.$disconnect();
  }
});
