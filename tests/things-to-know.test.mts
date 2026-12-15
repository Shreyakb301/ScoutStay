import assert from "node:assert/strict";
import test from "node:test";
import { readGuestRating, readPolicies, groupPolicies } from "../src/lib/things-to-know.ts";

test("separates Airbnb policy summaries without mixing cancellation and arrival", () => {
  const cards = readPolicies(`Things to know
Check in after 3:00 PM
Check out before 11:00 AM, self check-in with smart lock
House rules
Review these details for a smooth stay.
No smoking
Show more
Safety & property
Carbon monoxide alarm, smoke alarm, must climb stairs
Show more
Free cancellation before January 7. Cancel before check-in on January 8 for a partial refund.
Review this host's full policy for details.
Show more`);
  const groups = groupPolicies({bookingRequirements: cards.booking, houseRules: cards.rules, safety: cards.property, amenities: []});
  assert.deepEqual(groups.rules, ["No smoking"]);
  assert.deepEqual(groups.safety, ["Carbon monoxide alarm","smoke alarm","must climb stairs"]);
  assert.equal(groups.arrival.length, 3);
  assert.match(groups.cancellation[0], /partial refund/);
  assert.deepEqual(groups.booking, []);
});

test("reads the guest score and ignores host ratings", () => {
  const html = '<script type="application/ld+json">{"@type":"VacationRental","aggregateRating":{"ratingValue":"4.91","reviewCount":115}}</script>';
  assert.deepEqual(readGuestRating(html,""), {rating:4.91, reviewCount:115});
  assert.deepEqual(readGuestRating("", "Rated 4.92 out of 5 stars from 1,204 reviews"), {rating:4.92, reviewCount:1204});
  assert.deepEqual(readGuestRating("", "Hosted by Sue 4.9 · 123 reviews"), {});
});

test("stops at Airbnb navigation after the last policy in text and markdown", () => {
  for (const trail of ["1. [Airbnb](https://www.airbnb.com/)", "Airbnb", "1. Airbnb"]) {
    const cards = readPolicies("Cancellation policy\nFree cancellation before January 7\n" +
      trail + "\n2. United States\n3. Missouri\n4. Taney County\n5. Scott\nBooking help");
    assert.deepEqual(cards.booking, ["Free cancellation before January 7"]);
  }
});

test("existing briefs and comparisons ignore location trails while retaining real requirements", () => {
  const bookingRequirements = ["1. Airbnb", "2. United States", "3. Missouri", "4. Taney County", "5. Scott"];
  const slot = { bookingRequirements, houseRules: [], amenities: [] };
  assert.deepEqual(groupPolicies(slot).booking, []);
  const groups = groupPolicies({ ...slot, bookingRequirements: [...bookingRequirements,
    "Photo ID required", "Check-in after 3 PM", "Free cancellation before Friday"] });
  assert.deepEqual(groups.booking, ["Photo ID required"]);
  assert.deepEqual(groups.arrival, ["Check-in after 3 PM"]);
  assert.deepEqual(groups.cancellation, ["Free cancellation before Friday"]);
});
