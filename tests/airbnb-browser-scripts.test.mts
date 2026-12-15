import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {
  EXPAND_AIRBNB_AMENITIES_SCRIPT,
  EXTRACT_AIRBNB_AMENITIES_SCRIPT,
  CLOSE_AIRBNB_AMENITIES_SCRIPT,
  EXTRACT_AIRBNB_RULES_SCRIPT,
} from "../src/lib/airbnb-browser-scripts.ts";

test("extracts guest and room counts with intact browser regexes", () => {
  const result = vm.runInNewContext(EXTRACT_AIRBNB_AMENITIES_SCRIPT, {
    document: {
      body: { innerText: "6 guests · 2 bedrooms · 3 beds · 1.5 baths" },
      querySelectorAll: () => [],
    },
  });
  assert.equal(result.maxGuests, 6);
  assert.equal(result.bedrooms, 2);
  assert.equal(result.beds, 3);
  assert.equal(result.bathrooms, 1.5);
});

test("waits for a late amenity button and clicks it once", async () => {
  let queries = 0;
  let clicks = 0;
  const result = await vm.runInNewContext(EXPAND_AIRBNB_AMENITIES_SCRIPT, {
    document: { querySelectorAll: () => ++queries < 3 ? [] : [{
      textContent: "Show all 44 amenities",
      scrollIntoView() {},
      click() { clicks++; },
    }] },
    setTimeout: (callback: () => void) => callback(),
  });
  assert.equal(result.clicked, true);
  assert.equal(queries, 3);
  assert.equal(clicks, 1);
});

test("stops waiting when the listing has no amenity button", async () => {
  let now = 0;
  const result = await vm.runInNewContext(EXPAND_AIRBNB_AMENITIES_SCRIPT, {
    document: { querySelectorAll: () => [] },
    Date: { now: () => now },
    setTimeout: (callback: () => void, ms: number) => { now += ms; callback(); },
  });
  assert.equal(result.clicked, false);
  assert.equal(now, 10_000);
});

for (const heading of ["What this place offers", "What this hotel offers"]) {
  test(`extracts and closes ${heading} while ignoring a calendar dialog`, () => {
    let closed = false;
    class CloseButton { click() { closed = true; } }
    const rows = [
      { innerText: "Wifi", closest: () => ({ getAttribute: () => "Internet and office" }) },
      { innerText: "Toiletries\nShampoo, conditioner, shower gel", closest: () => ({ getAttribute: () => "Room amenities" }) },
      { innerText: "Pool", closest: () => ({ getAttribute: () => "Not available " }) },
      { innerText: "Dryer", closest: () => ({ getAttribute: () => null, previousElementSibling: { textContent: "NOT INCLUDED" } }) },
      { innerText: "Washer", closest: () => null, querySelector: (selector: string) => selector.includes("del") ? {} : null },
      { innerText: "Oven", closest: () => null, getAttribute: () => "Unavailable: Oven" },
      { innerText: "Kitchen", closest: () => ({ getAttribute: () => "Not included" }) },
    ];
    const dialog = {
      textContent: heading,
      querySelectorAll: (selector: string) => selector === "ul > li" ? rows : [],
      querySelector: () => new CloseButton(),
    };
    const context = {
      HTMLElement: CloseButton,
      document: {
        body: { innerText: "" },
        querySelectorAll: (selector: string) => {
          if (selector === '[role="dialog"]') return [{ textContent: "Choose your dates" }, dialog];
          if (selector === "button") return [{ textContent: "Show all 2 amenities" }];
          return [];
        },
      },
    };
    const result = vm.runInNewContext(EXTRACT_AIRBNB_AMENITIES_SCRIPT, context);
    assert.deepEqual(Array.from(result.amenities), ["Wifi", "Toiletries"]);
    assert.equal(result.expectedCount, 2);
    assert.equal(vm.runInNewContext(CLOSE_AIRBNB_AMENITIES_SCRIPT, context).closed, true);
    assert.equal(closed, true);
  });
}

test("hotel metadata supplies capacity without scraping counts from reviews", () => {
  const result = vm.runInNewContext(EXTRACT_AIRBNB_AMENITIES_SCRIPT, {
    document: {
      body: { innerText: "21 baths mentioned in unrelated text. 8 guests in another room." },
      querySelectorAll: (selector: string) => selector === 'script[type="application/ld+json"]' ? [{textContent: JSON.stringify({ '@type': 'Hotel', latitude: 48.8, longitude: 2.3, containsPlace: { occupancy: { value: 2 } } })}] : [],
    },
  });
  assert.equal(result.maxGuests, 2);
  assert.equal(result.bathrooms, null);
  assert.equal(result.latitude, 48.8);
});

test("extracts listing gallery photos while excluding avatars and icons", () => {
  const result = vm.runInNewContext(EXTRACT_AIRBNB_RULES_SCRIPT, {
    document: {
      querySelectorAll: (selector: string) => {
        if (selector.includes("photo-viewer-section")) {
          return [
            { currentSrc: "https://a0.muscache.com/im/pictures/hero.jpg?im_w=1200", getAttribute: () => null },
            { currentSrc: "https://a0.muscache.com/im/users/avatar.jpg", getAttribute: () => null },
            { currentSrc: "https://a0.muscache.com/im/pictures/hero.jpg?im_w=1200", getAttribute: () => null },
          ];
        }
        return [];
      },
    },
  });
  assert.deepEqual(Array.from(result.photos), [
    "https://a0.muscache.com/im/pictures/hero.jpg?im_w=1200",
  ]);
});
