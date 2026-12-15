/** Pure helpers for extracting and normalizing public Airbnb listing gallery photos. */

const BLOCKED_PHOTO_PATH_RE =
  /airbnbplatformassets|\/im\/users\/|\/user_profile|aki_policy=profile|airbnb-platform-assets|\.svg(?:$|\?)|\.ico(?:$|\?)|tile\.openstreetmap\.org|maps\.googleapis\.com/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Validate and normalize a single candidate photo URL. */
export function sanitizeListingPhotoUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (BLOCKED_PHOTO_PATH_RE.test(parsed.href)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function canonicalPhotoKey(urlString: string): string {
  try {
    const url = new URL(urlString);
    return `${url.origin}${url.pathname}`;
  } catch {
    return urlString;
  }
}

function photoResolutionScore(urlString: string): number {
  try {
    const url = new URL(urlString);
    const widthParam = Number(url.searchParams.get("im_w"));
    if (Number.isFinite(widthParam) && widthParam > 0) return widthParam;
    const policy = url.searchParams.get("aki_policy") ?? "";
    if (/xx_large|x_large/i.test(policy)) return 1200;
    if (/large/i.test(policy)) return 720;
    return 500;
  } catch {
    return 0;
  }
}

function addCandidate(byKey: Map<string, string>, raw: string) {
  const clean = sanitizeListingPhotoUrl(raw);
  if (!clean) return;
  const key = canonicalPhotoKey(clean);
  const existing = byKey.get(key);
  if (!existing || photoResolutionScore(clean) > photoResolutionScore(existing)) {
    byKey.set(key, clean);
  }
}

function collectJsonLdImageValues(value: unknown, out: string[]) {
  if (typeof value === "string") {
    out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectJsonLdImageValues(item, out);
    return;
  }
  if (isRecord(value)) {
    const direct = value.url ?? value.contentUrl ?? value.src;
    if (typeof direct === "string") out.push(direct);
  }
}

/**
 * Extract listing gallery photos from Firecrawl action results, JSON-LD,
 * top-section Airbnb markdown images, and OpenGraph metadata.
 */
export function extractListingPhotos(
  html: string,
  markdown: string,
  actionPhotos: string[] = []
): string[] {
  const byKey = new Map<string, string>();

  for (const photo of actionPhotos) {
    addCandidate(byKey, photo);
  }

  // JSON-LD VacationRental / Hotel nodes expose the listing's curated gallery.
  for (const match of html.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )) {
    try {
      const root = JSON.parse(match[1]);
      const nodes = Array.isArray(root)
        ? root
        : [root, ...(Array.isArray(root?.["@graph"]) ? root["@graph"] : [])];
      for (const node of nodes) {
        if (
          !isRecord(node) ||
          !["Hotel", "VacationRental", "LodgingBusiness", "BedAndBreakfast"].includes(
            String(node["@type"] ?? "")
          )
        ) {
          continue;
        }
        const urls: string[] = [];
        collectJsonLdImageValues(node.image, urls);
        for (const url of urls) addCandidate(byKey, url);
      }
    } catch {
      /* Ignore malformed JSON-LD blocks. */
    }
  }

  // Top markdown section before guest reviews/host bio/footer recommendations.
  const topMarkdown = markdown.split(
    /^## (?:Guest reviews|Reviews|Meet your host|Things to know|Explore other options)\b/m
  )[0];
  for (const match of topMarkdown.matchAll(/!\[[^\]]*\]\((https:\/\/[^)\s]+)\)/g)) {
    if (/muscache\.com\/im\/pictures/i.test(match[1])) {
      addCandidate(byKey, match[1]);
    }
  }

  // OpenGraph / Twitter hero photo fallback.
  for (const match of html.matchAll(
    /<meta\b[^>]*(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*content=["']([^"']+)["'][^>]*>/gi
  )) {
    addCandidate(byKey, match[1]);
  }
  for (const match of html.matchAll(
    /<meta\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>/gi
  )) {
    addCandidate(byKey, match[1]);
  }

  return [...byKey.values()].slice(0, 8);
}
