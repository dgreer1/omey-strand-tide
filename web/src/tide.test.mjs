import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { findWindows } from "./tide.ts";
import { formatIrishTime, localDateToUtc } from "./irish-time.ts";

test("Irish local times show the correct winter and summer UTC offsets", () => {
  assert.match(formatIrishTime("2026-12-05T08:48:00Z"), /8:48.*UTC\+0$/);
  assert.match(formatIrishTime("2026-07-16T00:23:00Z"), /1:23.*UTC\+1$/);
});

test("clock changes show the correct offset and local-day length", () => {
  assert.match(formatIrishTime("2027-03-28T00:30:00Z"), /12:30.*UTC\+0$/);
  assert.match(formatIrishTime("2027-03-28T01:30:00Z"), /2:30.*UTC\+1$/);
  assert.match(formatIrishTime("2026-10-25T00:30:00Z"), /1:30.*UTC\+1$/);
  assert.match(formatIrishTime("2026-10-25T01:30:00Z"), /1:30.*UTC\+0$/);
  assert.equal(localDateToUtc("2027-03-29") - localDateToUtc("2027-03-28"), 23 * 3_600_000);
  assert.equal(localDateToUtc("2026-10-26") - localDateToUtc("2026-10-25"), 25 * 3_600_000);
});

test("interpolates falling and rising crossings around low water", () => {
  const points = [1, -1, -2, 2].map((level, index) => ({ time: index * 900_000, level }));
  assert.deepEqual(findWindows(points, 0), [
    { start: 450_000, end: 2_250_000, startKnown: true, endKnown: true },
  ]);
});

test("the unadjusted opening level matches the reported December opening", () => {
  const rows = readFileSync(new URL("../../Cleggan_-10.14_53.57_tide_ts.csv", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => line.startsWith("2026-12-05 "));
  const points = rows.map((row) => {
    const [time, level] = row.split(",");
    return { time: Date.parse(`${time.replace(" ", "T")}Z`), level: Number(level) };
  });
  const windows = findWindows(points, 0.63);
  const close = windows.find((window) => window.end > Date.parse("2026-12-05T12:00:00Z"));
  const open = windows.find((window) => window.start > Date.parse("2026-12-05T14:00:00Z"));
  assert.ok(close && open);
  assert.ok(Math.abs(close.end - Date.parse("2026-12-05T13:01:00Z")) < 60_000);
  assert.ok(Math.abs(open.start - Date.parse("2026-12-05T16:50:00Z")) < 60_000);
  const adjusted = findWindows(points, -0.11);
  const adjustedClose = adjusted.find((window) => window.end > Date.parse("2026-12-05T10:00:00Z"));
  const adjustedOpen = adjusted.find((window) => window.start > Date.parse("2026-12-05T14:00:00Z"));
  assert.ok(adjustedClose && adjustedOpen);
  assert.ok(Math.abs(adjustedClose.end - Date.parse("2026-12-05T11:40:00Z")) < 60_000);
  assert.ok(Math.abs(adjustedOpen.start - Date.parse("2026-12-05T18:05:00Z")) < 60_000);
});

test("the recalibrated level reproduces the reported 7 December closing", () => {
  const rows = readFileSync(new URL("../../Cleggan_-10.14_53.57_tide_ts.csv", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => line.startsWith("2026-12-07 "));
  const points = rows.map((row) => {
    const [time, level] = row.split(",");
    return { time: Date.parse(`${time.replace(" ", "T")}Z`), level: Number(level) };
  });
  const closing = findWindows(points, 0.7866).find((window) =>
    window.end > Date.parse("2026-12-07T12:00:00Z"));
  assert.ok(closing && closing.endKnown);
  assert.ok(Math.abs(closing.end - Date.parse("2026-12-07T14:46:00Z")) < 1_000);
});

test("a below-threshold period can last across multiple low tides", () => {
  const rows = readFileSync(new URL("../../Cleggan_-10.14_53.57_tide_ts.csv", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => /^2026-09-(19|20|21) /.test(line));
  const points = rows.map((row) => {
    const [time, level] = row.split(",");
    return { time: Date.parse(`${time.replace(" ", "T")}Z`), level: Number(level) };
  });
  const spanning = findWindows(points, 0.63).find((window) =>
    window.start < Date.parse("2026-09-20T00:00:00Z") &&
    window.end > Date.parse("2026-09-21T00:00:00Z"));
  assert.ok(spanning);
  assert.ok(spanning.startKnown && spanning.endKnown);
  assert.ok(spanning.end - spanning.start > 48 * 60 * 60_000);
});

test("handles exact threshold, absent windows and incomplete boundaries", () => {
  assert.deepEqual(findWindows([{ time: 0, level: 1 }, { time: 1, level: 2 }], 0), []);
  assert.deepEqual(findWindows([
    { time: 0, level: -1 }, { time: 1, level: 0 }, { time: 2, level: 1 },
  ], 0), [{ start: 0, end: 1, startKnown: false, endKnown: true }]);
  assert.deepEqual(findWindows([
    { time: 0, level: 1 }, { time: 1, level: 0 }, { time: 2, level: -1 },
  ], 0), [{ start: 1, end: 2, startKnown: true, endKnown: false }]);
});
