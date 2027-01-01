import test from "node:test";
import assert from "node:assert/strict";
import {
  controls,
  islandPreset,
  keys,
  styleSchema,
  timeLabel,
  clockValues,
} from "../apps/mobile/src/dockSpec";
import type { Options } from "../apps/mobile/src/store";

test("all dock controls have restorable defaults and validated settings", () => {
  const defaults = Object.fromEntries(keys.map((k) => [k, controls[k][2]]));
  assert.deepEqual(
    styleSchema.parse(JSON.parse(JSON.stringify(defaults))),
    defaults,
  );
  assert.deepEqual(
    styleSchema.parse({
      start: 1020,
      outside: false,
      pillX: 0,
      miniY: -6,
      panelColor: "#121212",
      account: "excluded",
    }),
    {
      start: 1020,
      outside: false,
      pillX: 0,
      miniY: -6,
      panelColor: "#121212",
    },
  );
  for (const invalid of [
    { start: 1440 },
    { pillColor: "invalid" },
    { timerSize: -1 },
    { outside: 1 },
    { format: "abc" },
    { tileSize: 1.5 },
  ])
    assert.equal(styleSchema.safeParse(invalid).success, false);
  assert.equal(timeLabel(0), "00:00");
  assert.equal(timeLabel(1020), "17:00");
});
test("Clock preset matches 1080px screen and keeps exact edits", () => {
  const options = {
    dockClock: true,
    position: "Auto",
    dockIcons: true,
    dockSpeed: 100,
    opacity: 90,
    dockStyle: {},
  } as Options;
  const v = clockValues(1080, 2408, 2.475, options);
  assert.deepEqual(
    [
      v.pillW,
      v.pillH,
      v.pillX,
      v.pillTop,
      v.panelW,
      v.panelH,
      v.panelTop,
      v.panelX,
      v.pillOpacity,
    ],
    [398, 96, 341, 17, 1058, 266, 17, 11, 90],
  );
  const changed = clockValues(1080, 2408, 2.475, {
    ...options,
    dockStyle: { panelW: 1080, pillW: 402, outside: false },
  });
  assert.equal(changed.panelX, 0);
  assert.equal(changed.pillX, 339);
  assert.equal(changed.outside, false);
  const preset = clockValues(1080, 2408, 2.475, {
    ...options,
    dockStyle: islandPreset,
  });
  assert.deepEqual(
    [preset.pillW, preset.pillH, preset.pillX, preset.markSize, preset.panelH],
    [380, 54, 350, 36, 450],
  );
  assert.deepEqual(styleSchema.parse({ hideStatus: true }), {});
  assert.equal(v.easing, "Slide");
  assert.equal(preset.easing, "Slide");
  assert.equal(Number(preset.openMs) / 2, 320);
  assert.equal(Number(preset.closeMs) / 2, 260);
  assert.equal(preset.miniFormat, "MM:SS");
});
