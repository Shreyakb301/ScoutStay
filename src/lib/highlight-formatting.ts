/** Pure helpers for turning dense listing highlights and amenities into scannable titles and bullet lists. */

export interface FormattedHighlight {
  title: string;
  badge?: string;
  bullets: string[];
}

export interface AmenityGroup {
  category: string;
  items: string[];
}

const PREPOSITIONS_AND_CONNECTORS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "for",
  "of",
  "in",
  "on",
  "at",
  "to",
  "from",
  "by",
  "with",
  "near",
  "before",
  "after",
  "until",
  "during",
  "between",
  "into",
  "around",
  "through",
  "over",
  "under",
  "about",
  "as",
  "per",
  "via",
  "du",
  "de",
  "la",
  "le",
  "des",
  "el",
]);

const CONTINUATION_CAPITAL_WORDS = new Set([
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
  "am",
  "pm",
]);

const LIST_INTRODUCER_RE =
  /^(.*?)\b(?:includes?|including|features?|featuring|offers?|offering|such as|surrounded by|close to|near|steps from|minutes from|with access to|consists of|comprises)\s*:?\s+(.+)$/i;

const FEE_SUFFIX_RE =
  /\s*(?:,\s*|\s+\(|\s+)(?:available\s+)?(?:for a fee|at an additional charge|extra fee)\)?\s*$/i;

function capitalizeBullet(value: string): string {
  const cleaned = value
    .trim()
    .replace(/^[•\-*\s]+/, "")
    .replace(/[,;\s]+$/, "")
    .replace(/(?<!\b[ap]\.m)\.$/i, "")
    .replace(/^(?:a|an)\s+/i, "")
    .trim();
  if (!cleaned) return "";
  return cleaned.charAt(0).toLocaleUpperCase("en-US") + cleaned.slice(1);
}

function hasFactualSpecifics(text: string): boolean {
  return (
    /\d/.test(text) ||
    /\b(?:free|fee|charge|cost|paid|complimentary|included|daily|nightly|hourly|weekdays?|weekends?|adults?|guests?|pets?|smoking|reservation|advance)\b/i.test(
      text
    )
  );
}

function splitSentences(text: string): string[] {
  const masked = text
    .replace(/\b([ap])\.m\./gi, "$1\u0000m\u0000")
    .replace(/\b(e\.g|i\.e|St|Dr|Mr|Mrs|Ms)\./g, "$1\u0000");

  return masked
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((part) => part.replace(/\u0000/g, ".").trim())
    .filter(Boolean);
}

function splitCommaList(raw: string, allowTwoWithoutAnd: boolean): string[] {
  const cleaned = raw.trim().replace(/[.!?\s]+$/, "");
  if (!cleaned) return [];
  if (/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+\d{4}\b/i.test(cleaned)) {
    return [];
  }

  const separator = cleaned.includes(";") ? /\s*;\s*/ : /\s*,\s*/;
  if (!separator.test(cleaned)) return [];

  const parts = cleaned
    .split(separator)
    .map((part) => part.replace(/^(?:and|or)\s+/i, "").trim())
    .filter(Boolean);

  if (parts.length < 2) return [];
  if (parts.length === 2 && !allowTwoWithoutAnd && !/,\s*(?:and|or)\s+/i.test(cleaned)) {
    return [];
  }
  return parts.map(capitalizeBullet).filter(Boolean);
}

function extractBulletsFromSentence(sentence: string, allowTwoWithoutAnd: boolean): {
  bullets: string[];
  extractedLead?: string;
} {
  const clean = sentence.trim().replace(/[.]+$/, "").trim();
  if (!clean) return { bullets: [] };

  const match = clean.match(LIST_INTRODUCER_RE);
  if (match) {
    const prefix = match[1].trim().replace(/[,:;\-–—\s]+$/, "");
    const listItems = splitCommaList(match[2], true);
    if (listItems.length >= 2) {
      if (prefix && hasFactualSpecifics(prefix)) {
        return {
          bullets: [capitalizeBullet(prefix), ...listItems],
        };
      }
      return {
        bullets: listItems,
        extractedLead: prefix ? capitalizeBullet(prefix) : undefined,
      };
    }
  }

  const directList = splitCommaList(clean, allowTwoWithoutAnd);
  if (directList.length >= 2) {
    return { bullets: directList };
  }

  return { bullets: [capitalizeBullet(clean)].filter(Boolean) };
}

function splitHeadingAndBody(text: string): { heading: string; body: string } | null {
  // 1. Explicit colon separator (avoid splitting URLs or times like 4:00 PM)
  const colonMatch = text.match(/^([^:]{2,70}):\s+(.+)$/);
  if (colonMatch && !/^https?$/i.test(colonMatch[1].trim())) {
    return {
      heading: colonMatch[1].trim(),
      body: colonMatch[2].trim(),
    };
  }

  // 2. Explicit dash / em-dash separator
  const dashMatch = text.match(/^(.{2,70}?)\s+[—–-]\s+(.+)$/);
  if (dashMatch) {
    return {
      heading: dashMatch[1].trim(),
      body: dashMatch[2].trim(),
    };
  }

  // 3. Multi-sentence highlight where the first sentence is a concise title
  const sentences = splitSentences(text);
  if (sentences.length >= 2 && sentences[0].length <= 75) {
    return {
      heading: sentences[0].replace(/[.!?]+$/, "").trim(),
      body: sentences.slice(1).join(" "),
    };
  }

  // 4. Implicit boundary from adjacent card heading + body joined with a space
  const boundaryRe = /\s+(?=[A-Z])/g;
  let match: RegExpExecArray | null;
  while ((match = boundaryRe.exec(text)) !== null) {
    const idx = match.index;
    const left = text.slice(0, idx).trim();
    const right = text.slice(idx).trim();
    if (left.length < 4 || left.length > 65) continue;
    if (!/[a-z0-9)]$/.test(left)) continue;

    const leftTokens = left.split(/\s+/);
    const lastWord = leftTokens[leftTokens.length - 1].replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    if (!lastWord || PREPOSITIONS_AND_CONNECTORS.has(lastWord)) continue;
    if (lastWord === "am" || lastWord === "pm") continue;

    const rightTokens = right.split(/\s+/);
    const firstRightWord = rightTokens[0].replace(/[^a-zA-Z]/g, "").toLowerCase();
    if (CONTINUATION_CAPITAL_WORDS.has(firstRightWord)) continue;

    if (rightTokens.length >= 3 && (/[.!?]$/.test(right) || rightTokens.length >= 4 || LIST_INTRODUCER_RE.test(right))) {
      return { heading: left, body: right };
    }
  }

  return null;
}

function splitTitleBadge(rawTitle: string): { title: string; badge?: string } {
  const feeMatch = rawTitle.match(FEE_SUFFIX_RE);
  if (feeMatch) {
    const stripped = rawTitle.slice(0, feeMatch.index).trim().replace(/[,:;\-–—\s]+$/, "");
    if (stripped.length >= 3) {
      return { title: stripped, badge: "For a fee" };
    }
  }
  return { title: rawTitle };
}

/** Format a raw highlight or descriptive rule into a heading, optional badge, and bullet points. */
export function formatHighlightItem(raw: string): FormattedHighlight {
  const text = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!text) return { title: "", bullets: [] };

  const split = splitHeadingAndBody(text);
  if (split) {
    const { title, badge } = splitTitleBadge(split.heading);
    const sentences = splitSentences(split.body);
    const bullets = sentences.flatMap(
      (sentence) => extractBulletsFromSentence(sentence, true).bullets
    );

    if (
      !badge &&
      bullets.length === 1 &&
      /^(?:available\s+)?(?:for a fee|at an additional charge)$/i.test(bullets[0])
    ) {
      return {
        title,
        badge: "For a fee",
        bullets: [],
      };
    }

    return {
      title,
      badge,
      bullets,
    };
  }

  // No separate heading: check if it's a single sentence with an embedded list or multiple sentences
  const sentences = splitSentences(text);
  if (sentences.length >= 2) {
    const first = sentences[0].replace(/[.!?]+$/, "").trim();
    const restBullets = sentences
      .slice(1)
      .flatMap((sentence) => extractBulletsFromSentence(sentence, true).bullets);
    if (first.length <= 75) {
      const { title, badge } = splitTitleBadge(first);
      return { title, badge, bullets: restBullets };
    }
    return {
      title: "",
      bullets: sentences.flatMap((sentence) => extractBulletsFromSentence(sentence, true).bullets),
    };
  }

  const single = extractBulletsFromSentence(text, false);
  if (single.bullets.length >= 2) {
    const { title, badge } = splitTitleBadge(single.extractedLead ?? "");
    return {
      title,
      badge,
      bullets: single.bullets,
    };
  }

  const { title, badge } = splitTitleBadge(text.replace(/\.$/, ""));
  return { title, badge, bullets: [] };
}

const AMENITY_CATEGORY_RULES: { category: string; pattern: RegExp }[] = [
  {
    category: "Kitchen & dining",
    pattern:
      /\b(?:kitchen|coffee|espresso|kettle|microwave|oven|stove|refrigerator|fridge|freezer|dishwasher|toaster|blender|dishes|silverware|utensils|cooking|baking|dining|wine glasses|barbecue|bbq|grill)\b/i,
  },
  {
    category: "Bath & laundry",
    pattern:
      /\b(?:washer|dryer|laundry|laundromat|shampoo|conditioner|body soap|soap|shower|bathtub|bath|hair dryer|hangers|iron|essentials|linens|pillows|blankets|towels|hot water|bidet)\b/i,
  },
  {
    category: "Climate, work & tech",
    pattern:
      /\b(?:wi[\s-]?fi|internet|air conditioning|ac|heating|heat|fan|tv|television|workspace|desk|ethernet|fireplace|sound system|speaker)\b/i,
  },
  {
    category: "Safety & access",
    pattern:
      /\b(?:smoke alarm|smoke detector|carbon monoxide|fire extinguisher|first aid|security camera|lock|self check-in|keypad|private entrance|parking|garage|elevator|doorman|concierge|front desk)\b/i,
  },
  {
    category: "Outdoor & leisure",
    pattern:
      /\b(?:pool|hot tub|jacuzzi|patio|balcony|backyard|garden|outdoor|deck|terrace|gym|fitness|board games|games|sauna|beach|ski|bike|bicycle|crib|high chair)\b/i,
  },
];

/** Group flat amenity lists into readable categories without dropping or rewriting items. */
export function groupAmenitiesByCategory(amenities: string[]): AmenityGroup[] {
  const buckets = new Map<string, string[]>();
  const order = [...AMENITY_CATEGORY_RULES.map((rule) => rule.category), "Other amenities"];

  for (const amenity of amenities) {
    const matched = AMENITY_CATEGORY_RULES.find((rule) => rule.pattern.test(amenity));
    const category = matched ? matched.category : "Other amenities";
    const list = buckets.get(category) ?? [];
    list.push(amenity);
    buckets.set(category, list);
  }

  return order
    .filter((category) => (buckets.get(category)?.length ?? 0) > 0)
    .map((category) => ({
      category,
      items: buckets.get(category)!,
    }));
}
