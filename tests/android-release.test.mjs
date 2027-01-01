import test from "node:test";
import assert from "node:assert/strict";
import { isUpgrade, readVersion } from "../scripts/android-version.mjs";

const old = { version: "1.9.9", code: 27 };
test("release planning ignores ordinary pushes and compares versions numerically", () => {
  assert.equal(isUpgrade(old, old), false);
  assert.equal(isUpgrade({version:"1.10.0", code:28}, old), true);
  assert.equal(isUpgrade({version:"2.0.0", code:29}, old), true);
});
test("release planning rejects code reuse, downgrades and inconsistent metadata", () => {
  for (const version of ["1.9.8", "1.9.9", "1.9.10-beta", "1.9.010", "1.9.10\nextra=1"])
    assert.throws(() => isUpgrade({version, code:28}, old));
  assert.throws(() => isUpgrade({version:"1.9.10", code:27}, old));
  const json = JSON.stringify({expo:{version:"1.9.9"}});
  const gradle = 'versionName "1.9.9"\nversionCode 27';
  assert.deepEqual(readVersion(json, gradle), old);
  assert.throws(() => readVersion(json, gradle.replace("1.9.9","1.10.0")));
});
