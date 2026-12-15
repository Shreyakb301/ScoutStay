import assert from "node:assert/strict";
import test from "node:test";
import {
  formatHighlightItem,
  groupAmenitiesByCategory,
} from "../src/lib/highlight-formatting.ts";

test("splits breakfast highlight with fee badge and food bullets", () => {
  const result = formatHighlightItem(
    "Breakfast for a fee Elevated morning fare includes organic cakes, fine teas, and scrambled eggs with Meaux mustard."
  );
  assert.deepEqual(result, {
    title: "Breakfast",
    badge: "For a fee",
    bullets: [
      "Organic cakes",
      "Fine teas",
      "Scrambled eggs with Meaux mustard",
    ],
  });
});

test("handles colon-separated highlight headings and lists", () => {
  const result = formatHighlightItem(
    "Breakfast for a fee: Elevated morning fare includes organic cakes, fine teas, and scrambled eggs with Meaux mustard."
  );
  assert.deepEqual(result, {
    title: "Breakfast",
    badge: "For a fee",
    bullets: [
      "Organic cakes",
      "Fine teas",
      "Scrambled eggs with Meaux mustard",
    ],
  });
});

test("preserves concrete hours alongside itemized bullets", () => {
  const result = formatHighlightItem(
    "Self-serve bar Pour yourself a drink from 2 p.m. to 2 a.m. featuring artisanal spirits, craft beers, and local wines."
  );
  assert.deepEqual(result, {
    title: "Self-serve bar",
    badge: undefined,
    bullets: [
      "Pour yourself a drink from 2 p.m. to 2 a.m.",
      "Artisanal spirits",
      "Craft beers",
      "Local wines",
    ],
  });
});

test("keeps street names intact while bulleting nearby highlights", () => {
  const result = formatHighlightItem(
    "Located on Rue du Faubourg Saint-Honoré. Surrounded by boutiques, galleries, and haute couture houses."
  );
  assert.deepEqual(result, {
    title: "Located on Rue du Faubourg Saint-Honoré",
    badge: undefined,
    bullets: ["Boutiques", "Galleries", "Haute couture houses"],
  });
});

test("preserves month dates in cancellation headings", () => {
  const result = formatHighlightItem(
    "Free cancellation before December 17 Get a full refund if you change your mind."
  );
  assert.deepEqual(result, {
    title: "Free cancellation before December 17",
    badge: undefined,
    bullets: ["Get a full refund if you change your mind"],
  });
});

test("handles standalone fee-only highlight cleanly", () => {
  const result = formatHighlightItem("Flexible breakfast options Available for a fee.");
  assert.deepEqual(result, {
    title: "Flexible breakfast options",
    badge: "For a fee",
    bullets: [],
  });
});

test("trims leading articles from itemized bullets", () => {
  const result = formatHighlightItem(
    "Resort access: Shared amenities include an outdoor pool, hot tub, and game room."
  );
  assert.deepEqual(result, {
    title: "Resort access",
    badge: undefined,
    bullets: ["Outdoor pool", "Hot tub", "Game room"],
  });
});

test("keeps short simple rules unsplit", () => {
  assert.deepEqual(formatHighlightItem("No smoking"), {
    title: "No smoking",
    badge: undefined,
    bullets: [],
  });
  assert.deepEqual(formatHighlightItem("Check-in after 4:00 PM"), {
    title: "Check-in after 4:00 PM",
    badge: undefined,
    bullets: [],
  });
});

test("groups amenities into readable categories without dropping items", () => {
  const input = [
    "Wi-Fi",
    "Kitchen",
    "Coffee maker",
    "Washer",
    "Smoke alarm",
    "Pool",
    "Long term stays allowed",
  ];
  const groups = groupAmenitiesByCategory(input);
  const flattened = groups.flatMap((group) => group.items).sort();
  assert.deepEqual(flattened, [...input].sort());
  assert.ok(groups.some((group) => group.category === "Kitchen & dining"));
  assert.ok(groups.some((group) => group.category === "Safety & access"));
});
