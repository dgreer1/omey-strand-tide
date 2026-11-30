import { strict as assert } from "node:assert";
import { test } from "node:test";
import { findWindows } from "./tide.ts";

test("interpolates falling and rising crossings around low water", () => {
  const points = [1, -1, -2, 2].map((level, index) => ({ time: index * 900_000, level }));
  assert.deepEqual(findWindows(points, 0), [
    { start: 450_000, end: 2_250_000, startKnown: true, endKnown: true },
  ]);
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
