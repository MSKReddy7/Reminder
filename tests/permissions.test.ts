import test from "node:test";
import assert from "node:assert/strict";
import { nextPermission } from "../apps/mobile/src/permissionSteps";

test("first launch requests only missing, unskipped permissions in order", () => {
  const keys = [
    "notifications",
    "exact",
    "overlay",
    "accessibility",
    "battery",
  ] as const;
  const state = {
    notifications: true,
    exact: false,
    overlay: true,
    accessibility: false,
    battery: true,
  };
  assert.equal(nextPermission(keys, undefined, []), undefined);
  assert.equal(nextPermission(keys, state, []), "exact");
  assert.equal(
    nextPermission(keys, { ...state, exact: true }, []),
    "accessibility",
  );
  assert.equal(
    nextPermission(keys, state, ["exact", "accessibility"]),
    undefined,
  );
  assert.equal(
    nextPermission(keys, { ...state, exact: true, accessibility: true }, []),
    undefined,
  );
});
