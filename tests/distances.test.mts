import assert from "node:assert/strict";
import test from "node:test";
import { nearestTransit } from "../src/lib/distances.ts";

const origin = { latitude: 0, longitude: 0 };
const stop = (latitude: number, transitMode?: "bus" | "train") => ({
  id: String(latitude), category: "transit" as const, latitude, longitude: 0, transitMode,
});

test("nearest bus and train distances are measured independently in meters", () => {
  assert.deepEqual(nearestTransit(origin, [
    stop(0.005, "bus"), stop(0.002, "train"), stop(0.001, "bus"), stop(0.004, "train"),
  ], 800), { bus: 111, train: 222 });
});

test("omit absent, unclassified and distant transit while retaining zero distance", () => {
  assert.deepEqual(nearestTransit(origin, [], 800), {});
  assert.deepEqual(nearestTransit(origin, [stop(0.001), stop(0.009, "bus")], 800), {});
  assert.deepEqual(nearestTransit(origin, [stop(0, "train")], 800), { train: 0 });
});
