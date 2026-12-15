import type { NearbyPlace } from "./types";

const EARTH_RADIUS_KM = 6371;

export function haversineKm(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export interface TransitDistances {
  bus?: number;
  train?: number;
}

/** Straight-line meters from the listing pin, omitting unavailable modes. */
export function nearestTransit(
  origin: { latitude: number; longitude: number },
  places: NearbyPlace[],
  radiusMeters: number
): TransitDistances {
  const distances: TransitDistances = {};
  for (const place of places) {
    const mode = place.transitMode;
    if (!mode || place.category !== "transit") continue;
    const meters = 1000 * haversineKm(
      origin.latitude, origin.longitude, place.latitude, place.longitude
    );
    if (meters <= radiusMeters) {
      distances[mode] = Math.min(distances[mode] ?? Infinity, Math.round(meters));
    }
  }
  return distances;
}
