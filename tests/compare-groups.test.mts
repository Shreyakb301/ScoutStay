import test from "node:test";
import assert from "node:assert/strict";
import { compareGroups } from "../src/lib/compare-groups.ts";
import { amenityKey } from "../src/lib/amenity-comparison.ts";

test("separates universal amenities from overlaps across five stays", () => {
  const result = compareGroups([
    ["Wi-Fi", "Pool"], ["Wifi", "Pool"], ["Wifi"], ["Wifi", "Kitchen"], ["Wifi", "Gym"],
  ], amenityKey);
  assert.deepEqual(result.common, ["Wi-Fi"]);
  assert.deepEqual(result.differences, [["Pool"], ["Pool"], [], ["Kitchen"], ["Gym"]]);
});

test("two listings retain their original order and ignore duplicate labels", () => {
  assert.deepEqual(compareGroups([["Wifi", "Wi-Fi", "Gym"], ["Pool", "Wifi"]], amenityKey),
    { common: ["Wifi"], differences: [["Gym"], ["Pool"]] });
});
