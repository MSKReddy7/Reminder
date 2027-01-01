import test from "node:test";
import assert from "node:assert/strict";
import {
  countdown,
  nextTimes,
  timeWithSeconds,
} from "../apps/mobile/src/nextTimes";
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
  assert.deepEqual(times("12:10"), {
    alarm: at("17:30"),
    refresh: at("12:11"),
  });
  assert.equal(times("17:30").alarm, at("18:30"));
  assert.equal(times("22:59").alarm, at("23:00"));
  assert.equal(times("23:00").alarm, at("23:10"));
  assert.equal(times("23:11", { intervals: [60, 60, 7] }).alarm, at("23:14"));
  assert.deepEqual(times("23:59"), {
    alarm: "None today",
    refresh: end,
  });
});
test("Today respects pauses, quiet hours and completion", () => {
  assert.equal(times("17:00", { float: false }).alarm, at("23:00"));
  assert.equal(
    times("17:00", { quietStart: 1050, quietEnd: 1120 }).alarm,
    at("19:30"),
  );
  assert.equal(times("23:10", { pause: at("23:21") }).alarm, at("23:30"));
  assert.equal(times("17:00", { rest: [5] }).alarm, "Rest day");
  assert.deepEqual(nextTimes(at("12:00"), end, options, false, true, false), {
    alarm: "None today",
    refresh: end,
  });
  assert.equal(
    nextTimes(at("12:00"), end, options, true, false, false).refresh,
    "Off",
  );
});
test("short intervals align to the hour, including non-divisors", () => {
  const custom: Partial<Options> = { intervals: [60, 20, 10] };
  assert.equal(times("17:29", custom).alarm, at("17:40"));
  assert.equal(times("17:31", custom).alarm, at("17:40"));
  assert.equal(times("17:40", custom).alarm, at("18:00"));
  assert.equal(times("17:56", { intervals: [60, 7, 10] }).alarm, at("18:00"));
  assert.equal(times("18:00", { intervals: [60, 7, 10] }).alarm, at("18:07"));
  assert.equal(times("17:30", { intervals: [60, 90, 10] }).alarm, at("19:00"));
  assert.equal(timeWithSeconds(at("17:30") + 9000, options.zone), "17:30:09");
});
test("refresh intervals use local midnight and stop at a date change", () => {
  assert.equal(times("12:01", { refreshMinutes: 5 }).refresh, at("12:05"));
  assert.equal(times("12:05", { refreshMinutes: 5 }).refresh, at("12:10"));
  assert.equal(times("12:05", { refreshMinutes: 90 }).refresh, at("13:30"));
  assert.equal(times("12:05", { refreshMinutes: 5000 }).refresh, end);
});
test("both countdowns tick once a second and advance on a scheduled minute", () => {
  const now = at("22:58") + 58050;
  const next = nextTimes(now, end, options, true, true, true);
  assert.equal(countdown(next.alarm, now, options.zone), "23:00:00 - 62s");
  assert.equal(countdown(next.refresh, now, options.zone), "22:59:00 - 2s");
  assert.equal(
    countdown(next.refresh, now + 1000, options.zone),
    "22:59:00 - 1s",
  );
  const later = times("22:59");
  assert.equal(
    countdown(later.refresh, at("22:59"), options.zone),
    "23:00:00 - 60s",
  );
  assert.equal(countdown(end, end - 3500, options.zone), "00:00:00 - 4s");
  assert.equal(countdown("None today", now, options.zone), "None today");
});
