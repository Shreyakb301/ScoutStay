/**
 * Server-only listing scraper. Firecrawl is the only provider. Imported
 * exclusively by the API route so provider
 * credentials are never bundled into client code.
 */

import "server-only";
import { readGuestRating, readPolicies } from "@/lib/things-to-know";
import { extractBookingPrice, withBookingDates } from "@/lib/booking-price";
import { extractListingHighlights } from "@/lib/extract-listing-highlights";
import { listingEvidence, extractHighlightCards } from "@/lib/listing-highlights";
import { extractPublicLocation, airbnbMapUrl, validCoordinates } from "@/lib/listing-location";
import { extractListingPhotos } from "@/lib/listing-photos";

import { extractFirecrawlActionListingData } from "@/lib/firecrawl-action-result";
import type { ScrapeErrorCode } from "@/lib/scrape-types";

const FIRECRAWL_SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape";
// Firecrawl's documented default is 60 seconds. Structured extraction can
// take longer than a plain scrape, especially on Airbnb's client-rendered UI.
const FIRECRAWL_PROVIDER_TIMEOUT_MS = 75_000;
const FIRECRAWL_REQUEST_TIMEOUT_MS = 85_000;

import {
  EXPAND_AIRBNB_AMENITIES_SCRIPT,
  EXTRACT_AIRBNB_AMENITIES_SCRIPT,
  CLOSE_AIRBNB_AMENITIES_SCRIPT,
  EXTRACT_AIRBNB_RULES_SCRIPT,
  EXTRACT_AIRBNB_PRICE_SCRIPT,
} from "@/lib/airbnb-browser-scripts";

export type ScrapeProvider = "firecrawl";

export interface ListingScrape {
  item: unknown;
  provider: ScrapeProvider;
  url: string;
}

export class ScrapeError extends Error {
  code: ScrapeErrorCode;
  constructor(code: ScrapeErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "ScrapeError";
  }
}

function isoDate(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export interface ScrapeOptions {
  /** ISO YYYY-MM-DD trip dates and guest count, from the trip intake. */
  checkIn?: string;
  checkOut?: string;
  adults?: number;
  currency?: string;
}

/** Apply dates and guests because Airbnb uses them to surface a nightly rate. */
function withStayParams(rawUrl: string, opts: ScrapeOptions = {}): string {
  try {
    const url = new URL(withBookingDates(rawUrl, opts));
    if (!url.searchParams.has("check_in"))
      url.searchParams.set("check_in", opts.checkIn || isoDate(45));
    if (!url.searchParams.has("check_out"))
      url.searchParams.set("check_out", opts.checkOut || isoDate(48));
    if (!url.searchParams.has("adults"))
      url.searchParams.set("adults", String(opts.adults || 2));
    return url.toString();
  } catch {
    return rawUrl;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasUsableListingData(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return [
    "title",
    "pricePerNight",
    "address",
    "city",
    "description",
    "amenities",
  ].some((key) => {
    const field = value[key];
    if (Array.isArray(field)) return field.length > 0;
    if (typeof field === "string") return field.trim().length > 0;
    return field !== null && field !== undefined;
  });
}

function errorMessage(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  if (typeof body.error === "string") return body.error;
  if (isRecord(body.error) && typeof body.error.message === "string") {
    return body.error.message;
  }
  return typeof body.message === "string" ? body.message : undefined;
}

async function scrapeWithFirecrawl(
  url: string,
  opts: ScrapeOptions
): Promise<unknown> {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) {
    throw new ScrapeError("not_configured", "Firecrawl is not configured.");
  }

  let response: Response;
  try {
    response = await fetch(FIRECRAWL_SCRAPE_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url: withStayParams(url, opts),
        // Amenity rows come from the expanded dialog. Public page metadata
        // supplies map coordinates; listing prose is categorized separately.
        formats: ["markdown", "rawHtml"],
        onlyMainContent: false,
        waitFor: 2_000,
        actions: [
          {
            type: "executeJavascript",
            script: EXPAND_AIRBNB_AMENITIES_SCRIPT,
          },
          { type: "wait", milliseconds: 5_000 },
          {
            type: "executeJavascript",
            script: EXTRACT_AIRBNB_AMENITIES_SCRIPT,
          },
          {
            type: "executeJavascript",
            script: CLOSE_AIRBNB_AMENITIES_SCRIPT,
          },
          { type: "wait", milliseconds: 1_000 },
          {
            type: "executeJavascript",
            script: EXTRACT_AIRBNB_RULES_SCRIPT,
          },
          { type: "executeJavascript", script: EXTRACT_AIRBNB_PRICE_SCRIPT },
        ],
        timeout: FIRECRAWL_PROVIDER_TIMEOUT_MS,
        location: { country: "US", languages: ["en-US"] },
        proxy: "auto",
        // Interactive actions force a fresh browser session in Firecrawl.
        maxAge: 0,
        storeInCache: false,
      }),
      signal: AbortSignal.timeout(FIRECRAWL_REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new ScrapeError("timeout", "Firecrawl timed out.");
    }
    throw new ScrapeError("provider_error", "Could not reach Firecrawl.");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ScrapeError("provider_error", "Firecrawl returned invalid data.");
  }

  if (response.status === 408 || response.status === 504) {
    throw new ScrapeError("timeout", "Firecrawl timed out.");
  }
  if (response.status === 402 || response.status === 429) {
    throw new ScrapeError(
      "provider_limit",
      errorMessage(body) || "Firecrawl usage or rate limit reached."
    );
  }
  if (!response.ok) {
    throw new ScrapeError(
      "provider_error",
      errorMessage(body) || `Firecrawl returned ${response.status}.`
    );
  }

  const data = isRecord(body) && isRecord(body.data) ? body.data : null;
  const actionAmenities = data
    ? extractFirecrawlActionListingData(data)
    : null;
  const metadata = data && isRecord(data.metadata) ? data.metadata : null;
  const rawHtml = typeof data?.rawHtml === "string" ? data.rawHtml : "";
  const markdown = typeof data?.markdown === "string" ? data.markdown : "";
  const publicLocation = extractPublicLocation(rawHtml);
  const enrichment = await extractListingHighlights(listingEvidence(markdown));
  const fallbackHighlights = extractHighlightCards(rawHtml, markdown);
  const highlights = enrichment.warning ? fallbackHighlights : enrichment.highlights;
  const images = extractListingPhotos(rawHtml, markdown, actionAmenities?.photos);
  const hasActionLocation = validCoordinates(actionAmenities?.latitude, actionAmenities?.longitude);
  const policyText = markdown.split(/^#{1,4}\s+Things to know\s*$/im)[1]?.split(/^##\s/m)[0] || "";
  const cards = readPolicies(actionAmenities?.policies ?? "");
  const fallback = readPolicies(policyText);
  const policies = {
    rules: cards.rules.length ? cards.rules : fallback.rules,
    property: cards.property.length ? cards.property : fallback.property,
    booking: [...new Set([...cards.booking, ...fallback.booking])],
  };
  const item = {
    ...readGuestRating(rawHtml, (actionAmenities?.summary || "") + "\n" + markdown),
    safety: policies.property,
    checkInInfo: policies.booking.filter(line => !/cancel|refund/i.test(line)).join("\n"),
    bookingPrice: data ? extractBookingPrice(data, withStayParams(url, opts)) : null,
    highlights,
    highlightsSource: enrichment.warning ? "listing-cards" : "openai",
    extractionWarnings: enrichment.warning ? [enrichment.warning] : [],
    airbnbMapUrl: airbnbMapUrl(url),
    locationSource: publicLocation?.source ?? (hasActionLocation ? "airbnb-structured" : undefined),
    title:
      (typeof metadata?.title === "string" && metadata.title.trim()) ||
      "Airbnb listing",
    amenities: actionAmenities?.amenities ?? [],
    amenitiesExpectedCount: actionAmenities?.expectedCount ?? null,
    latitude: publicLocation?.latitude ?? (hasActionLocation ? actionAmenities?.latitude : null),
    longitude: publicLocation?.longitude ?? (hasActionLocation ? actionAmenities?.longitude : null),
    city: publicLocation?.label ?? actionAmenities?.locationLabel ?? null,
    houseRules: policies.rules.length ? policies.rules : actionAmenities?.houseRules ?? [],
    cancellationPolicy: policies.booking.filter(line => /cancel|refund/i.test(line)).join("\n") || actionAmenities?.cancellationInfo || null,
    maxGuests: actionAmenities?.maxGuests ?? null,
    bedrooms: actionAmenities?.bedrooms ?? null,
    beds: actionAmenities?.beds ?? null,
    bathrooms: actionAmenities?.bathrooms ?? null,
    images,
  };
  if (!hasUsableListingData(item) || item.amenities.length === 0) {
    throw new ScrapeError(
      "no_data",
      "The listing’s amenity list could not be read. Airbnb may not have loaded it or the listing may be unavailable. Retry, or paste the amenities for manual review."
    );
  }
  return item;
}

/** Scrape one Airbnb listing with Firecrawl. */
export async function scrapeAirbnbListing(
  url: string,
  opts: ScrapeOptions = {}
): Promise<ListingScrape> {
  if (!process.env.FIRECRAWL_API_KEY) {
    throw new ScrapeError(
      "not_configured",
      "Scraping is not configured. Set FIRECRAWL_API_KEY."
    );
  }
  return {
    item: await scrapeWithFirecrawl(url, opts),
    provider: "firecrawl",
    url: withStayParams(url, opts),
  };
}
