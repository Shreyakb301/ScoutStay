/**
 * Airbnb renders only a short amenity preview in the page body. The complete
 * list is mounted in a dialog after the "Show all … amenities" button is
 * clicked, so structured extraction must run against that expanded DOM.
 */
export const EXPAND_AIRBNB_AMENITIES_SCRIPT = String.raw`
(async () => {
  const deadline = Date.now() + 10_000;
  let trigger;
  do {
    trigger = Array.from(document.querySelectorAll("button")).find((button) => {
      const text = (button.textContent || "").replace(/\s+/g, " ").trim();
      return /show all .*amenit/i.test(text);
    });
    if (trigger) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  } while (Date.now() < deadline);
  if (!trigger) return { clicked: false };
  trigger.scrollIntoView({ block: "center", inline: "nearest" });
  trigger.click();
  return { clicked: true, text: trigger.textContent?.trim() || "" };
})()
`;

export const EXTRACT_AIRBNB_AMENITIES_SCRIPT = String.raw`
(() => {
  const trigger = Array.from(document.querySelectorAll('button')).find((button) =>
    /show all .*amenit/i.test((button.textContent || '').replace(/\s+/g, ' ').trim())
  );
  const match = trigger?.textContent?.match(/show all\s+(\d+)\s+amenit/i);
  const expectedCount = match ? Number(match[1]) : null;
  const rental = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
    .flatMap((script) => {
      try {
        const parsed = JSON.parse(script.textContent || 'null');
        return Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        return [];
      }
    })
    .find((item) => item && ['VacationRental', 'Hotel', 'LodgingBusiness', 'BedAndBreakfast'].includes(item['@type']));
  const location = {
    latitude: typeof rental?.latitude === 'number' ? rental.latitude : null,
    longitude: typeof rental?.longitude === 'number' ? rental.longitude : null,
    locationLabel:
      typeof rental?.address?.addressLocality === 'string'
        ? rental.address.addressLocality
        : null,
  };
  const pageText = document.body?.innerText || '';
  const firstCount = (pattern) => {
    const match = pageText.match(pattern);
    if (!match) return null;
    const value = Number(match[1]);
    return Number.isFinite(value) ? value : null;
  };
  // Hotel pages contain multiple room offers and reviews. Whole-page counts
  // can mistake review prose for room capacity; use selected-room metadata.
  const hotel = rental?.['@type'] === 'Hotel';
  const occupancy = rental?.containsPlace?.occupancy?.value;
  const propertyDetails = {
    maxGuests: typeof occupancy === 'number' ? occupancy : firstCount(/\b(\d+(?:\.\d+)?)\s+guests?\b/i),
    bedrooms: hotel ? null : firstCount(/\b(\d+(?:\.\d+)?)\s+bedrooms?\b/i),
    beds: hotel ? null : firstCount(/\b(\d+(?:\.\d+)?)\s+beds?\b/i),
    bathrooms: hotel ? null : firstCount(/\b(\d+(?:\.\d+)?)\s+(?:baths?|bathrooms?)\b/i),
  };
  // Dated Airbnb URLs can render a calendar/pricing element with
  // role="dialog" before the amenity modal. Select the dialog by its visible
  // heading instead of assuming the first dialog belongs to amenities.
  // Hotel listings use “What this hotel offers” for the same amenity UI.
  const dialog = Array.from(document.querySelectorAll('[role="dialog"]')).find(
    (candidate) => /what this (?:place|hotel) offers/i.test(candidate.textContent || '')
  );
  if (!dialog) return { amenities: [], expectedCount, ...location, ...propertyDetails };
  const rows = Array.from(dialog.querySelectorAll('ul > li')).filter((row) => {
    const list = row.closest('ul');
    const excluded = /\b(?:not included|not available|unavailable|not provided)\b/i;
    const labelledBy = list?.getAttribute('aria-labelledby') || '';
    const heading = labelledBy.split(/\s+/).map(id => document.getElementById?.(id)?.textContent).join(' ');
    if ([list?.getAttribute('aria-label'), heading, list?.previousElementSibling?.textContent,
         row.getAttribute?.('aria-label'), row.innerText].some(text => excluded.test(text || ''))) return false;
    if (row.querySelector?.('s, del, [style*="line-through"]')) return false;
    const label = row.querySelector?.('span, div') || row;
    return ![row, label].some(node => globalThis.getComputedStyle?.(node).textDecorationLine?.includes('line-through'));
  });
  const amenities = Array.from(new Set(
    rows
      .map((row) => (row.innerText || '').split('\n')[0]?.trim() || '')
      .filter(Boolean)
  ));

  return {
    amenities,
    expectedCount,
    ...location,
    ...propertyDetails,
  };
})()
`;

export const CLOSE_AIRBNB_AMENITIES_SCRIPT = String.raw`
(() => {
  const dialog = Array.from(document.querySelectorAll('[role="dialog"]')).find(
    (candidate) => /what this (?:place|hotel) offers/i.test(candidate.textContent || '')
  );
  const close = dialog?.querySelector('button[aria-label*="close" i]');
  if (!(close instanceof HTMLElement)) return { closed: false };
  close.click();
  return { closed: true };
})()
`;

/** Read the public summaries in Airbnb's “Things to know” cards. */
export const EXTRACT_AIRBNB_RULES_SCRIPT = String.raw`
(() => {
  const heading = Array.from(document.querySelectorAll('h2,h3,[role="heading"]')).find(
    node => /^things to know$/i.test(node.textContent.trim())
  );
  const section = heading?.closest('section') || document.querySelector?.('[data-section-id="POLICIES_DEFAULT"]');
  const policies = section?.innerText || document.body?.innerText?.split(/Things to know\s*\n/i)[1] || '';
  const summary = document.querySelector?.('[data-section-id="OVERVIEW_DEFAULT"]')?.innerText || '';

  const photoNodes = Array.from(
    document.querySelectorAll(
      '[data-testid="photo-viewer-section"] img, [data-section-id="HERO_DEFAULT"] img, [data-section-id="PHOTO_TOUR_SCROLLABLE_MODAL"] img, main picture img[src*="muscache.com/im/pictures"]'
    )
  );
  const photos = Array.from(new Set(
    photoNodes
      .map((img) => img.currentSrc || img.getAttribute('src') || '')
      .filter((src) => /^https:\/\//i.test(src) && !/airbnbplatformassets|\/im\/users\/|\/user_profile|aki_policy=profile|\.svg(?:$|\?)/i.test(src))
  )).slice(0, 8);

  return {
    policies: policies.slice(0, 3500),
    summary: summary.slice(0, 1500),
    photos,
  };
})()
`;


/** Read the selected-date booking widget, excluding recommendations and room upsells. */
export const EXTRACT_AIRBNB_PRICE_SCRIPT = String.raw`
(() => {
  const widget = document.querySelector('[data-testid="book-it-default"]') || document.querySelector('[data-section-id="BOOK_IT_SIDEBAR"]');
  if (!widget) return { bookingQuote: null };
  const labels = Array.from(widget.querySelectorAll('[aria-label]')).map(node => node.getAttribute('aria-label') || '').join(' ');
  const checkIn = labels.match(/check-in:\s*(\d{4}-\d{2}-\d{2})/i)?.[1];
  const checkOut = labels.match(/check-?out:\s*(\d{4}-\d{2}-\d{2})/i)?.[1];
  return { bookingQuote: { text: widget.innerText || '', checkIn, checkOut } };
})()
`;
