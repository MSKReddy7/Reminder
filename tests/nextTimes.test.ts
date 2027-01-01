import test from "node:test";
import assert from "node:assert/strict";
import { nextTimes, timeWithSeconds } from "../apps/mobile/src/nextTimes";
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
  assert.deepEqual(times("12:10"), { alarm: "17:30:00", refresh: "12:11:00" });
  assert.equal(times("17:30").alarm, "18:30:00");
  assert.equal(times("22:59").alarm, "23:00:00");
  assert.equal(times("23:00").alarm, "23:10:00");
  assert.equal(times("23:11", { intervals: [60, 60, 7] }).alarm, "23:14:00");
  assert.deepEqual(times("23:59"), {
    alarm: "None today",
    refresh: "Tomorrow · 00:00:00",
  });
});
test("Today respects pauses, quiet hours and completion", () => {
  assert.equal(times("17:00", { float: false }).alarm, "23:00:00");
  assert.equal(
    times("17:00", { quietStart: 1050, quietEnd: 1120 }).alarm,
    "19:30:00",
  );
  assert.equal(times("23:10", { pause: at("23:21") }).alarm, "23:30:00");
  assert.equal(times("17:00", { rest: [5] }).alarm, "Rest day");
  assert.deepEqual(nextTimes(at("12:00"), end, options, false, true, false), {
    alarm: "None today",
    refresh: "Tomorrow · 00:00:00",
  });
  assert.equal(
    nextTimes(at("12:00"), end, options, true, false, false).refresh,
    "Off",
  );
});
test("short intervals align to the hour, including non-divisors", () => {
  const custom: Partial<Options> = { intervals: [60, 20, 10] };
  assert.equal(times("17:29", custom).alarm, "17:40:00");
  assert.equal(times("17:31", custom).alarm, "17:40:00");
  assert.equal(times("17:40", custom).alarm, "18:00:00");
  assert.equal(times("17:56", { intervals: [60, 7, 10] }).alarm, "18:00:00");
  assert.equal(times("18:00", { intervals: [60, 7, 10] }).alarm, "18:07:00");
  assert.equal(times("17:30", { intervals: [60, 90, 10] }).alarm, "19:00:00");
  assert.equal(timeWithSeconds(at("17:30") + 9000, options.zone), "17:30:09");
});
test("refresh intervals use local midnight and stop at a date change", () => {
  assert.equal(times("12:01", { refreshMinutes: 5 }).refresh, "12:05:00");
  assert.equal(times("12:05", { refreshMinutes: 5 }).refresh, "12:10:00");
  assert.equal(times("12:05", { refreshMinutes: 90 }).refresh, "13:30:00");
  assert.equal(
    times("12:05", { refreshMinutes: 5000 }).refresh,
    "Tomorrow · 00:00:00",
  );
});
