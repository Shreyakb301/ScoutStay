export interface ListingLocation {
  latitude: number;
  longitude: number;
  label: string | null;
  source: "airbnb-map" | "airbnb-structured";
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export function validCoordinates(lat: unknown, lng: unknown): boolean {
  return typeof lat === "number" && Number.isFinite(lat) && Math.abs(lat) <= 90 &&
    typeof lng === "number" && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

/** Read the public listing map's own data, never a tile center or nearby POI. */
export function extractPublicLocation(html: string): ListingLocation | null {
  const structured: ListingLocation[] = [];
  const maps: ListingLocation[] = [];
  const pair = (v: Record<string, unknown>, source: ListingLocation["source"], label: unknown) => {
    const geo = record(v.geo) ? v.geo : record(v.coordinate) ? v.coordinate : v;
    const lat = geo.latitude ?? geo.lat;
    const lng = geo.longitude ?? geo.lng;
    return validCoordinates(lat, lng) ? {
      latitude: lat as number, longitude: lng as number,
      label: typeof label === "string" ? label : null, source,
    } : null;
  };
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/type=["']application\/(?:ld\+)?json["']/i.test(match[1])) continue;
    let parsed: unknown;
    try { parsed = JSON.parse(match[2]); } catch { continue; }
    const isLd = /ld\+json/i.test(match[1]);
    const walk = (value: unknown, path: string, depth: number) => {
      if (depth > 40 || !value || typeof value !== "object") return;
      if (record(value)) {
        if (isLd && ["Hotel", "VacationRental", "LodgingBusiness", "BedAndBreakfast"].some(type =>
          value["@type"] === type || (Array.isArray(value["@type"]) && value["@type"].includes(type)))) {
          const loc = pair(value, "airbnb-structured", record(value.address) ? value.address.addressLocality : null);
          if (loc) structured.push(loc);
        }
        if (!isLd && /\.data\.node\.pdpPresentation\.location$/.test(path) && value.__typename === "StaysPdpLocation") {
          const loc = pair(value, "airbnb-map", value.locationName);
          if (loc) maps.push(loc);
        }
      }
      for (const [key, child] of Object.entries(value)) {
        if (/recommend|similar|nearby|poi/i.test(key)) continue;
        walk(child, `${path}.${key}`, depth + 1);
      }
    };
    walk(parsed, "", 0);
  }
  // Conflicting candidates are ambiguous: let the user choose instead.
  const candidates = maps.length ? maps : structured;
  const first = candidates[0];
  return first && candidates.every(v => Math.abs(v.latitude - first.latitude) < 0.001 && Math.abs(v.longitude - first.longitude) < 0.001) ? first : null;
}

export function airbnbMapUrl(url: string): string {
  const result = new URL(url);
  result.pathname = result.pathname.replace(/\/$/, "").replace(/\/map$/, "") + "/map";
  return result.toString();
}
