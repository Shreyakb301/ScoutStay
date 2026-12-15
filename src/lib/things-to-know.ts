import type { ListingHighlights } from "./listing-highlights";

const arrival = /\b(?:check[ -]?(?:in|out)|smart lock|lockbox|keypad)\b/i;
const cancellation = /\b(?:cancel\w*|refund\w*|non-refundable)\b/i;
const requirement = /\b(?:book(?:ing)?|reservations?|deposits?|payment|prepay\w*|credit card|photo id|government-issued id|identity verification|minimum (?:age|stay)|years? old|must be \d+|required|mandatory|fees?|tax(?:es)?|night minimum|minimum of \d+ nights?)\b/i;
// Airbnb's numbered location trail can follow the final policy without a heading.
const navigation = /^(?:\d+[.)]\s*)?(?:airbnb(?:\s*[›»>]|$)|explore other options|where you[’']ll be|site footer|support|report this listing|meet your host|similar listings|breadcrumbs?\b)/i;
const safety = /\b(?:smoke alarm|carbon monoxide|fire extinguisher|first aid kit|security cameras?|must climb stairs|noise decibel monitor|unfenced|no railing)\b/i;
const filler = /^(?:show more|learn more|review these details for a smooth stay|review this host[’']s full policy for details|review the cancellation policy before booking|things to know)\.?$/i;

export function readPolicies(text: string) {
  const rules: string[] = [];
  const property: string[] = [];
  const booking: string[] = [];
  let group: string[] | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/^[#>\s*-]+/, "").replaceAll("**", "").replace(/\s+/g, " ").trim();
    if (!line || filler.test(line)) continue;
    if (navigation.test(line)) break;
    if (/^(?:hotel |house )rules$/i.test(line)) { group = rules; continue; }
    if (/^safety (?:&|and) property$/i.test(line)) { group = property; continue; }
    if (/^cancellation policy$/i.test(line)) { group = booking; continue; }
    if (/^check[ -]?in (?:and|&) check[ -]?out$/i.test(line)) { group = booking; continue; }
    if (cancellation.test(line) || arrival.test(line)) group = booking;
    else if (safety.test(line)) group = property;
    else if (requirement.test(line) && group !== rules && group !== property) group = booking;
    else if (/^(?:no (?:pets|parties|smoking|events)|\d+ guests? maximum|pets allowed|quiet hours)/i.test(line)) group = rules;
    if (group === booking && !arrival.test(line) && !cancellation.test(line) && !requirement.test(line)) continue;
    if (group && line.length <= 900) {
      if (group === property || (group === booking && !cancellation.test(line))) {
        group.push(...line.split(/,\s+(?=(?:carbon monoxide|smoke alarm|must climb stairs|self check[ -]?in|check[ -]?out|security camera|fire extinguisher)\b)/i));
      } else group.push(line);
    }
  }
  return { rules, property, booking };
}

export function groupPolicies(slot: {
  bookingRequirements: string[];
  houseRules: string[];
  highlights?: ListingHighlights;
  amenities: string[];
  safety?: string[];
}) {
  const groups = { arrival: [] as string[], rules: [] as string[], cancellation: [] as string[],
    safety: [...(slot.safety ?? [])], booking: [] as string[] };
  function add(line: string, fallback: "booking" | "rules") {
    const text = line.trim();
    if (!text || filler.test(text) || navigation.test(text)) return;
    if (cancellation.test(text)) groups.cancellation.push(text);
    else if (arrival.test(text)) groups.arrival.push(text);
    else if (safety.test(text)) groups.safety.push(text);
    else if (fallback === "rules" || requirement.test(text)) groups[fallback].push(text);
  }
  for (const line of [...slot.bookingRequirements, ...slot.highlights?.booking ?? []]) add(line, "booking");
  for (const line of [...slot.houseRules, ...slot.highlights?.houseRules ?? []]) add(line, "rules");
  if (!groups.safety.length) groups.safety = slot.amenities.filter(item => safety.test(item));
  return groups;
}

export function readGuestRating(html: string, summary: string) {
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const root = JSON.parse(match[1]);
      for (const node of Array.isArray(root) ? root : [root, ...(root?.["@graph"] ?? [])]) {
        if (!["VacationRental", "Hotel", "LodgingBusiness", "BedAndBreakfast", "Apartment"].includes(node?.["@type"])) continue;
        const aggregate = node.aggregateRating;
        const rating = Number(aggregate?.ratingValue);
        const count = Number(aggregate?.reviewCount ?? aggregate?.ratingCount);
        if (rating > 0 && rating <= 5 && Number(aggregate.bestRating ?? 5) === 5) {
          return { rating, reviewCount: Number.isSafeInteger(count) && count > 0 ? count : null };
        }
      }
    } catch { /* Try the visible listing summary instead. */ }
  }
  const header = summary.split(/(?:Hosted by|Meet your host|About this (?:space|place)|What this place offers)/i)[0].slice(0, 1500);
  const match = header.replace(/[\[\]*]/g, "").match(/(?:^|\s|★)([1-5](?:\.\d{1,2})?)\s*(?:out of 5(?: stars?)?)?[.\s·•★,-]+(?:from\s+|based on\s+)?([\d,]+)\s+reviews?\b/i);
  if (!match || Number(match[1]) > 5) return {};
  return { rating: Number(match[1]), reviewCount: Number(match[2].replaceAll(",", "")) };
}
