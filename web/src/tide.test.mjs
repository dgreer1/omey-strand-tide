import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { findWindows } from "./tide.ts";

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
