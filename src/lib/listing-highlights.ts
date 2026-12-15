export const highlightCategories = ["neighborhood", "property", "booking", "houseRules"] as const;
export type HighlightCategory = typeof highlightCategories[number];
export type ListingHighlights = Record<HighlightCategory, string[]>;
export const emptyHighlights = (): ListingHighlights => ({ neighborhood: [], property: [], booking: [], houseRules: [] });

/** Keep only text actually present in the scraped source, never model inventions. */
export function validateHighlights(value: unknown, source: string): ListingHighlights {
  const result = emptyHighlights();
  if (!value || typeof value !== "object") return result;
  const normalize = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim();
  const evidence = normalize(source);
  for (const category of highlightCategories) {
    const items = (value as Record<string, unknown>)[category];
    if (!Array.isArray(items)) continue;
    result[category] = [...new Set(items.filter((item): item is string =>
      typeof item === "string" && item.trim().length >= 3 && item.length <= 700 && evidence.includes(normalize(item))
    ).map((item) => item.trim()))].slice(0, 12);
  }
  return result;
}

/** Remove navigation/media noise, retaining the actual public listing prose. */
export function listingEvidence(markdown: string): string {
  const start = markdown.search(/^# /m);
  return markdown.slice(start < 0 ? 0 : start)
    .split(/^## (?:Guest reviews|Reviews|Meet your host)\b/m)[0]
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*/g, "")
    .replace(/\\\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim().slice(0, 45_000);
}

/** Backup for model outages: use Airbnb's explicit highlight cards, not generated prose. */
export function extractHighlightCards(html: string, markdown: string): ListingHighlights {
  const result = emptyHighlights();
  const add = (name: string, description: string) => {
    const cleanName = name.trim();
    const cleanDesc = description.trim();
    const joined = !cleanDesc
      ? cleanName
      : /[.!?:—-]$/.test(cleanName)
        ? `${cleanName} ${cleanDesc}`
        : `${cleanName}: ${cleanDesc}`;
    const text = joined.replace(/\s+/g, " ").trim();
    const category = /cancel|check.in|check.out/i.test(name) ? "booking"
      : /located|location|neighborhood|nearby|walking|walkable|district/i.test(name) ? "neighborhood"
      : /house rules|smoking|pets|parties/i.test(name) ? "houseRules" : "property";
    if (text && !result[category].includes(text)) result[category].push(text);
  };
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const root = JSON.parse(match[1]);
      const nodes = Array.isArray(root) ? root : [root, ...(Array.isArray(root['@graph']) ? root['@graph'] : [])];
      for (const node of nodes) {
        if (!['Hotel', 'VacationRental', 'LodgingBusiness', 'BedAndBreakfast'].includes(node?.['@type'])) continue;
        for (const card of node.amenityFeature ?? []) {
          if (typeof card.name === 'string' && typeof card.value === 'string') add(card.name, card.value);
        }
      }
    } catch { /* Malformed metadata does not invalidate the import. */ }
  }
  // Booking badges depend on the selected dates and may be absent from JSON-LD.
  const text = listingEvidence(markdown);
  const section = text.match(/Listing highlights\s+([\s\S]*?)(?:Choose your room|About |What this |$)/)?.[1] ?? '';
  const paragraphs = section.split(/\n\s*\n/).map(v => v.trim()).filter(Boolean);
  for (let i = 0; i < paragraphs.length; i++) {
    if (/^Free cancellation\b/i.test(paragraphs[i])) {
      const detail = paragraphs[i + 1];
      add(paragraphs[i], detail && /refund|cancel/i.test(detail) ? detail : '');
    }
  }
  return result;
}
