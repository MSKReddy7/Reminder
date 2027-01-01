import test from "node:test";
import assert from "node:assert/strict";
import { nextTimes } from "../apps/mobile/src/nextTimes";
import type { Options } from "../apps/mobile/src/store";
import { defaults, defaultIntervals } from "../packages/shared-types";
const options = {
  minutes: defaults,
  intervals: defaultIntervals,
  float: true,
  dockEnabled: true,
  zone: "Asia/Kolkata",
  quietStart: 0,
  quietEnd: 0,
  pause: 0,
  rest: [],
} as unknown as Options;
const at = (t: string) => Date.parse("2027-01-01T" + t + ":00+05:30");
const end = at("00:00") + 86400000;
const times = (t: string, changes: Partial<Options> = {}) =>
  nextTimes(at(t), end, { ...options, ...changes }, true, true, true);
test("Today shows the next audible slot and automatic poll", () => {
  assert.deepEqual(times("12:10"), { alarm: "17:30", refresh: "12:11" });
  assert.equal(times("17:30").alarm, "18:30");
  assert.equal(times("22:59").alarm, "23:00");
  assert.equal(times("23:00").alarm, "23:10");
  assert.equal(times("23:11", { intervals: [60, 60, 7] }).alarm, "23:14");
  assert.deepEqual(times("23:59"), {
    alarm: "None today",
    refresh: "Tomorrow · 00:00",
  });
});
test("Today respects pauses, quiet hours and completion", () => {
  assert.equal(times("17:00", { float: false }).alarm, "23:00");
  assert.equal(
    times("17:00", { quietStart: 1050, quietEnd: 1120 }).alarm,
    "19:30",
  );
  assert.equal(times("23:10", { pause: at("23:21") }).alarm, "23:30");
  assert.equal(times("17:00", { rest: [5] }).alarm, "Rest day");
  assert.deepEqual(nextTimes(at("12:00"), end, options, false, true, false), {
    alarm: "None today",
    refresh: "Tomorrow · 00:00",
  });
  assert.equal(
    nextTimes(at("12:00"), end, options, true, false, false).refresh,
    "Off",
  );
});
