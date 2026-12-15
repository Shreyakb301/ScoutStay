import { resolveShare, shortenShare } from "./short-share";
import { decodePayload, encodePayload } from "./share-payload";
import { isValidAirbnbUrl } from "./listing-normalizer";
import { sanitizeListingPhotoUrl } from "./listing-photos";
import { highlightCategories, type ListingHighlights } from "./listing-highlights";
import type { BookingPrice } from "./booking-price";
import type { PlaceRef } from "./trip-intake";

export interface SharedListing {
  name: string;
  url: string;
  amenities: string[];
  bookingRequirements: string[];
  houseRules: string[];
  images: string[];
  latitude?: number;
  longitude?: number;
  locationLabel?: string;
  highlights?: ListingHighlights;
  maxGuests?: number;
  bedrooms?: number;
  beds?: number;
  bathrooms?: number;
  safety?: string[];
  rating?: number;
  reviewCount?: number;
  price?: BookingPrice | null;
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

function coordinates(item: { latitude?: number; longitude?: number }) {
  return typeof item.latitude === "number" && Math.abs(item.latitude) <= 90 &&
    typeof item.longitude === "number" && Math.abs(item.longitude) <= 180;
}

// Project only reviewed fields. Omit scrape evidence, tracking tokens and unrelated URL parameters.
function snapshot(item: SharedListing): SharedListing {
  const { name, url, amenities, bookingRequirements, houseRules, images, locationLabel,
    highlights, maxGuests, bedrooms, beds, bathrooms, price, rating, reviewCount, safety } = item;
  if (typeof name !== "string" || typeof url !== "string" || !isValidAirbnbUrl(url) ||
      !strings(amenities) || !strings(bookingRequirements) || !strings(houseRules) || !strings(images) ||
      (safety != null && !strings(safety)) ||
      (rating != null && !(Number.isFinite(rating) && rating > 0 && rating <= 5)) ||
      (reviewCount != null && !(Number.isSafeInteger(reviewCount) && reviewCount >= 0)) ||
      (locationLabel != null && typeof locationLabel !== "string") ||
      (highlights && !highlightCategories.every(k => strings(highlights[k]))) ||
      ![maxGuests, bedrooms, beds, bathrooms].every(n => n == null || Number.isFinite(n)) ||
      (price != null && (typeof price.amount !== "string" || typeof price.checkIn !== "string" ||
        typeof price.checkOut !== "string" || typeof price.currency !== "string" ||
        typeof price.startingFrom !== "boolean" || !Number.isFinite(price.guests) ||
        !Number.isFinite(price.nights)))) throw new Error("Invalid listing");
  const link = new URL(url);
  const clean = new URL(link.origin);
  clean.pathname = link.pathname;
  for (const field of ["check_in", "check_out", "adults", "currency"]) {
    const value = link.searchParams.get(field);
    if (value) clean.searchParams.set(field, value);
  }
  return {
    name, url: clean.href, amenities, bookingRequirements, houseRules, locationLabel,
    highlights, maxGuests, bedrooms, beds, bathrooms, price, rating, reviewCount, safety,
    images: images.filter(src => sanitizeListingPhotoUrl(src) &&
      /(^|\.)muscache\.com$/i.test(new URL(src).hostname)).slice(0, 8),
    ...(coordinates(item) && { latitude: item.latitude, longitude: item.longitude }),
  };
}

export async function shareListings(listings: SharedListing[], places: PlaceRef[]) {
  const token = await encodePayload({ listings: listings.map(snapshot), places });
  if (token.length > 64000) throw new Error("Link too large");
  return window.location.origin + "/compare#stays=" + await shortenShare(token);
}

export async function readListings(token: string) {
  if (token.length > 64000) return null;
  try {
    const data = await decodePayload(await resolveShare(token)) as { listings: SharedListing[]; places: PlaceRef[] };
    if (!Array.isArray(data.listings) || data.listings.length !== 2 ||
        !Array.isArray(data.places) || !data.places.every(place => coordinates(place) &&
          typeof place.name === "string" && typeof place.id === "string" &&
          typeof place.formattedAddress === "string")) return null;
    const [a, b] = data.listings.map(snapshot);
    return { a, b, places: data.places };
  } catch {
    return null;
  }
}
