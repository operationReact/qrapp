import test from "node:test";
import assert from "node:assert/strict";
import { dashboardRange } from "./dashboardRange.js";

const dates = (...args) => Object.values(dashboardRange(...args));
test("days are compared with the same number of days before", () => {
  assert.deepEqual(dates("today", "2026-12-25"), ["2026-12-25", "2026-12-25", "2026-12-24", "2026-12-24"]);
  assert.deepEqual(dates("yesterday", "2026-12-01"), ["2026-11-30", "2026-11-30", "2026-11-29", "2026-11-29"]);
  assert.deepEqual(dates("7d", "2026-12-25", 6), ["2026-12-19", "2026-12-25", "2026-12-12", "2026-12-18"]);
});
test("a month is compared with the month before, across year ends and short months", () => {
  assert.deepEqual(dates("month", "2026-12-25"), ["2026-12-01", "2026-12-25", "2026-11-01", "2026-11-25"]);
  assert.deepEqual(dates("month", "2027-03-31"), ["2027-03-01", "2027-03-31", "2027-02-01", "2027-02-28"]);
  assert.deepEqual(dates("lastMonth", "2027-01-05"), ["2026-12-01", "2026-12-31", "2026-11-01", "2026-11-30"]);
});
