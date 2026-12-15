"use client";

import { useEffect, useMemo, useState, type ComponentType } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import {
  Check,
  BedDouble,
  Bus,
  TrainFront,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CalendarDays,
  DoorOpen,
  ShieldCheck,
  Star,
  ExternalLink,
  Loader2,
  Link2,
  Martini,
  MapPin,
  Pencil,
  Plane,
  Plus,
  ArrowLeft,
  ScrollText,
  ShoppingBasket,
  Trees,
  TriangleAlert,
  Utensils,
  X,
} from "lucide-react";

import { readListings, shareListings } from "@/lib/share-listings";
import { PhotoComparison } from "@/components/photo-comparison";
import { compareGroups } from "@/lib/compare-groups";
import { groupPolicies } from "@/lib/things-to-know";
import { PriceComparison } from "@/components/price-comparison";
import { stayNights } from "@/lib/booking-price";
import { Panel } from "@/components/briefing";
import { PlaceAutocomplete } from "@/components/place-autocomplete";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  amenityKey,
  normalizeAmenityLabel,
  normalizeAmenityList,
} from "@/lib/amenity-comparison";
import {
  formatHighlightItem,
  groupAmenitiesByCategory,
} from "@/lib/highlight-formatting";
import {
  useTransitAssessment,
  type NeighborhoodHighlights,
} from "@/hooks/use-transit-assessment";
import { useAirportIntelligence } from "@/hooks/use-airport-intelligence";
import type { LngLat } from "@/lib/geocode";
import type { AirportIntelligence } from "@/lib/airport-intelligence";
import { isValidAirbnbUrl } from "@/lib/listing-normalizer";
import sampleAirbnbData from "@/lib/sample-airbnb-data.json";
import { emptyHighlights, type ListingHighlights } from "@/lib/listing-highlights";
import { airbnbMapUrl } from "@/lib/listing-location";
import { sanitizeListingPhotoUrl } from "@/lib/listing-photos";
import type { Confidence, NormalizedListing, ScrapeResult } from "@/lib/scrape-types";
import type { PlaceRef } from "@/lib/trip-intake";
import { cn } from "@/lib/utils";

const ComparisonLocationMap = dynamic(
  () =>
    import("@/components/comparison-location-map").then(
      (module) => module.ComparisonLocationMap
    ),
  {
    ssr: false,
    loading: () => <div className="h-72 animate-pulse bg-muted sm:h-80" />,
  }
);

type SlotStatus = "idle" | "loading" | "error" | "review" | "confirmed";

export interface ListingSlot {
  key: "A" | "B" | "C" | "D" | "E";
  label?: string;
  nightly?: string;
  estimatedPrice?: boolean;
  url: string;
  status: SlotStatus;
  listing?: NormalizedListing;
  price?: NormalizedListing["bookingPrice"];
  safety?: string[];
  rating?: number;
  reviewCount?: number;
  name: string;
  amenities: string[];
  error?: string;
  source?: "firecrawl" | "sample" | "manual";
  latitude?: number;
  longitude?: number;
  locationLabel?: string;
  highlights?: ListingHighlights;
  locationSource?: "airbnb-map" | "airbnb-structured" | "manual";
  bookingRequirements: string[];
  houseRules: string[];
  sampleAirport?: AirportIntelligence;
  sampleNeighborhood?: NeighborhoodHighlights;
  maxGuests?: number;
  bedrooms?: number;
  beds?: number;
  bathrooms?: number;
  images: string[];
}

function initialSlot(key: "A" | "B"): ListingSlot {
  return {
    key,
    url: "",
    status: "idle",
    name: "",
    amenities: [],
    bookingRequirements: [],
    houseRules: [],
    images: [],
  };
}

function textItems(value?: string | null): string[] {
  return value
    ? value
        .split(/\n+/)
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

function canonicalUrl(value: string): string {
  try {
    const url = new URL(value.trim());
    url.hash = "";
    url.search = "";
    url.hostname = url.hostname.toLowerCase();
    return url.toString().replace(/\/$/, "");
  } catch {
    return value.trim();
  }
}

function confidenceLabel(confidence?: Confidence): string {
  if (!confidence) return "Manual review";
  return `${confidence[0].toUpperCase()}${confidence.slice(1)} confidence`;
}

function countLabel(
  value: number | undefined,
  singular: string,
  plural: string
): string | null {
  if (typeof value !== "number") return null;
  return `${value} ${value === 1 ? singular : plural}`;
}

function propertyDetailItems(slot: ListingSlot): string[] {
  return [
    countLabel(slot.maxGuests, "guest", "guests"),
    countLabel(slot.bedrooms, "bedroom", "bedrooms"),
    countLabel(slot.beds, "bed", "beds"),
    countLabel(slot.bathrooms, "bath", "baths"),
  ].filter((item): item is string => item !== null);
}

function plainComparisonKey(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function differenceLabel(slot: ListingSlot, count: number) {
  return (count === 2 ? "Only " : "") + (slot.label ?? `Airbnb ${slot.key}`);
}

const gridDividers = "min-w-0 border-foreground not-first:border-t-2 sm:even:border-l-2 sm:nth-2:border-t-0 sm:last:odd:col-span-2";

const TONE_DOT_CLASS = {
  common: "bg-go",
  a: "bg-signal",
  b: "bg-primary",
  neutral: "bg-foreground/50",
} as const;

function renderAmenityText(amenity: string) {
  const colonIdx = amenity.indexOf(": ");
  if (colonIdx > 1 && colonIdx < 40) {
    return (
      <>
        <span className="font-medium text-foreground">{amenity.slice(0, colonIdx)}</span>
        <span className="text-muted-foreground">: {amenity.slice(colonIdx + 2)}</span>
      </>
    );
  }
  return amenity;
}

function AmenityList({
  items,
  tone,
}: {
  items: string[];
  tone: "common" | "a" | "b";
}) {
  const dotClass = TONE_DOT_CLASS[tone];

  if (items.length <= 6) {
    return (
      <ul className="mt-3 space-y-1.5">
        {items.map((amenity) => (
          <li key={amenity} className="flex items-start gap-2 text-sm leading-snug">
            <span className={cn("mt-2 size-1.5 shrink-0", dotClass)} aria-hidden />
            <span>{renderAmenityText(amenity)}</span>
          </li>
        ))}
      </ul>
    );
  }

  const groups = groupAmenitiesByCategory(items);
  return (
    <div className="@container -mx-4 -mb-4 mt-4 border-t border-border sm:-mx-5 sm:-mb-5">
      <div className="grid @min-[24rem]:grid-cols-2">
        {groups.map((group) => (
          <div
            key={group.category}
            className="min-w-0 border-border p-4 wrap-anywhere not-first:border-t @min-[24rem]:even:border-l @min-[24rem]:nth-2:border-t-0 @min-[24rem]:last:odd:col-span-2"
          >
            <h4 className="eyebrow text-foreground/80">
              {group.category}
            </h4>
            <ul className="mt-2 space-y-1.5">
              {group.items.map((amenity) => (
                <li key={amenity} className="flex items-start gap-2 text-sm leading-snug">
                  <span className={cn("mt-2 size-1.5 shrink-0", dotClass)} aria-hidden />
                  <span>{renderAmenityText(amenity)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function StructuredHighlightList({
  items,
  tone = "neutral",
}: {
  items: string[];
  tone?: "common" | "a" | "b" | "neutral";
}) {
  const dotClass = TONE_DOT_CLASS[tone];
  const formatted = items
    .map((item) => ({ raw: item, parsed: formatHighlightItem(item) }))
    .filter((entry) => entry.parsed.title || entry.parsed.bullets.length > 0);

  return (
    <div className="mt-3 space-y-2.5">
      {formatted.map(({ raw, parsed }, index) => {
        if (parsed.bullets.length === 0) {
          return (
            <div key={`${raw}-${index}`} className="flex items-start gap-2 text-sm leading-relaxed">
              <span className={cn("mt-2 size-1.5 shrink-0", dotClass)} aria-hidden />
              <div className="flex flex-wrap items-center gap-2">
                <span>{parsed.title}</span>
                {parsed.badge && (
                  <span className="text-xs font-medium text-muted-foreground">
                    {parsed.badge}
                  </span>
                )}
              </div>
            </div>
          );
        }

        return (
          <div key={`${raw}-${index}`}>
            {(parsed.title || parsed.badge) && (
              <div className="flex flex-wrap items-center gap-2">
                {parsed.title && (
                  <h5 className="text-sm font-semibold leading-snug">{parsed.title}</h5>
                )}
                {parsed.badge && (
                  <span className="text-xs font-medium text-muted-foreground">
                    {parsed.badge}
                  </span>
                )}
              </div>
            )}
            <ul className={cn("space-y-1.5", (parsed.title || parsed.badge) && "mt-2")}>
              {parsed.bullets.map((bullet, bulletIndex) => (
                <li
                  key={`${bullet}-${bulletIndex}`}
                  className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground"
                >
                  <span className={cn("mt-2 size-1.5 shrink-0", dotClass)} aria-hidden />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function ThingsComparison({
  title,
  icon: Icon,
  slots,
  values,
}: {
  title: string;
  icon: ComponentType<{ className?: string }>;
  slots: ListingSlot[];
  values: (slot: ListingSlot) => string[];
}) {
  const comparison = compareGroups(slots.map(values), plainComparisonKey);
  const commonLabel = `Common ${title.toLocaleLowerCase()}`;
  const uniqueSlots = slots
    .map((slot, index) => ({
      slot,
      index,
      items: comparison.differences[index],
    }))
    .filter((entry) => entry.items.length > 0);
  if (!comparison.common.length && uniqueSlots.length === 0) return null;

  return (
    <article className="overflow-hidden border-2 border-foreground bg-card">
      <div className="flex items-center gap-2 border-b-2 border-foreground bg-muted/50 px-4 py-3">
        <Icon className="size-4 text-signal" />
        <h3 className="text-sm font-bold uppercase tracking-wide">{title}</h3>
      </div>

      {comparison.common.length > 0 && (
        <div className={cn("bg-go/[0.04] p-4", uniqueSlots.length > 0 && "border-b-2 border-foreground")}>
          <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
            <span className="flex size-5 items-center justify-center bg-go text-white">
              <Check className="size-3.5" />
            </span>
            {commonLabel}
          </h4>
          <StructuredHighlightList items={comparison.common} tone="common" />
        </div>
      )}

      {uniqueSlots.length > 0 && (
        <div className={cn("grid", uniqueSlots.length > 1 && "sm:grid-cols-2")}>
          {uniqueSlots.map(({ slot, index, items }) => (
            <div
              key={slot.key}
              className={cn("p-4", uniqueSlots.length > 1 && gridDividers)}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "data flex size-7 shrink-0 items-center justify-center text-xs font-bold",
                    index === 0
                      ? "bg-signal text-signal-foreground"
                      : "bg-primary text-primary-foreground"
                  )}
                >
                  {slot.key}
                </span>
                <h4 className="text-xs font-bold uppercase tracking-wide">
                  {differenceLabel(slot, slots.length)}
                </h4>
              </div>
              <StructuredHighlightList items={items} tone={index === 0 ? "a" : "b"} />
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

export function AmenityReviewCard({
  onRemove,
  children,
  slot,
  onChange,
  onConfirm,
  onRetry,
  onManual,
}: {
  slot: ListingSlot;
  onChange: (patch: Partial<ListingSlot>) => void;
  onConfirm: () => void;
  onRemove?: () => void;
  children?: React.ReactNode;
  onRetry?: () => void;
  onManual?: () => void;
}) {
  const label = slot.label ?? `Airbnb ${slot.key}`;
  const [newAmenity, setNewAmenity] = useState("");
  const [newPhotoUrl, setNewPhotoUrl] = useState("");
  const amenityWarnings =
    slot.listing?.warnings.filter((warning) =>
      /amenit|firecrawl|entered manually|highlights|coordinates/i.test(warning)
    ) ?? [];

  const addAmenity = () => {
    const label = normalizeAmenityLabel(newAmenity);
    if (!label) return;
    onChange({ amenities: normalizeAmenityList([...slot.amenities, label]) });
    setNewAmenity("");
  };

  const addPhoto = () => {
    const clean = sanitizeListingPhotoUrl(newPhotoUrl);
    if (!clean || slot.images.includes(clean)) return;
    onChange({ images: [...slot.images, clean].slice(0, 8) });
    setNewPhotoUrl("");
  };

  if (slot.status === "loading") {
    return (
      <Panel bodyClassName="flex min-h-44 items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center" role="status">
          <Loader2 className="size-6 animate-spin text-signal" />
          <div>
            <p className="font-semibold">Importing Airbnb {slot.key}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Firecrawl is reading the listing and its amenities.
            </p>
          </div>
        </div>
      </Panel>
    );
  }

  if (slot.status === "error") {
    return (
      <Panel bodyClassName="flex min-h-44 flex-col justify-between gap-5 p-5">
        <div>
          <p className="flex items-center gap-2 font-semibold text-destructive">
            <TriangleAlert className="size-4" />
            Airbnb {slot.key} could not be imported
          </p>
          <p className="mt-2 text-sm text-muted-foreground">{slot.error}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            You can retry Firecrawl or enter the amenity list manually.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={onRetry}>
            Retry Firecrawl
          </Button>
          <Button type="button" onClick={onManual}>
            Review manually
          </Button>
        </div>
      </Panel>
    );
  }

  if (slot.status === "confirmed") {
    return (
      <Panel bodyClassName="flex min-h-44 flex-col justify-between gap-4 p-5">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow">{label} confirmed</p>
              <h3 className="mt-1 text-lg font-semibold">{slot.name}</h3>
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-go">
              <Check className="size-3.5" /> Reviewed
            </span>
          </div>
          <p className="mt-3 data text-sm">
            {slot.amenities.length} {slot.amenities.length === 1 ? "amenity" : "amenities"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => onChange({ status: "review" })}>
            <Pencil className="size-4" /> Edit amenities
          </Button>
          {onRemove && <Button type="button" variant="ghost" onClick={onRemove}>Remove</Button>}
        </div>
      </Panel>
    );
  }

  if (slot.status !== "review") return null;

  return (
    <Panel
      title={`Review ${label}`}
      aside={
        <span className="eyebrow">
          {slot.source === "sample"
            ? "Saved sample"
            : confidenceLabel(slot.listing?.amenities.confidence)}
        </span>
      }
      bodyClassName="flex flex-col gap-5 p-5"
    >
      {amenityWarnings.length > 0 && (
        <div className="border-l-2 border-caution pl-3">
          <p className="eyebrow text-caution">Check extracted data</p>
          <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
            {amenityWarnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor={`listing-${slot.key}-name`}>Listing name</Label>
        <Input
          id={`listing-${slot.key}-name`}
          value={slot.name}
          onChange={(event) => onChange({ name: event.target.value })}
          placeholder={`Airbnb ${slot.key}`}
        />
      </div>

      <div>
        <div className="flex items-center justify-between gap-3">
          <Label>
            {slot.source === "sample"
              ? "Saved sample amenities"
              : slot.listing ? "Amenities Firecrawl found" : "Amenities"}
          </Label>
          <span className="data text-xs text-muted-foreground">
            {slot.amenities.length} total
          </span>
        </div>
        {slot.amenities.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No amenities yet — add below.
          </p>
        ) : (
          <ul className="mt-3 grid gap-2 lg:grid-cols-2" aria-label={`Airbnb ${slot.key} amenities`}>
            {slot.amenities.map((amenity) => (
              <li key={amenity} className="flex items-center gap-2 text-sm">
                <span aria-hidden className={cn("size-1.5 shrink-0", TONE_DOT_CLASS[slot.key === "A" ? "a" : "b"])} />
                <span>{amenity}</span>
                <button
                  type="button"
                  onClick={() => onChange({ amenities: slot.amenities.filter((item) => item !== amenity) })}
                  className="text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Remove ${amenity} from Airbnb ${slot.key}`}
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`listing-${slot.key}-new-amenity`}>Add a missing amenity</Label>
        <div className="flex gap-2">
          <Input
            id={`listing-${slot.key}-new-amenity`}
            value={newAmenity}
            onChange={(event) => setNewAmenity(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addAmenity();
              }
            }}
            placeholder="e.g. Pool"
          />
          <Button type="button" variant="outline" onClick={addAmenity} disabled={!newAmenity.trim()}>
            <Plus className="size-4" /> Add
          </Button>
        </div>
      </div>

      <div className="grid gap-3 border-t border-border pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-semibold">Photos</h3>
          <span className="data text-xs text-muted-foreground">{slot.images.length} selected</span>
        </div>
        {slot.images.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {slot.images.map((src, photoIndex) => (
              <div key={src} className="group relative h-16 w-24 overflow-hidden border border-border bg-muted">
                <Image
                  src={src}
                  alt={`${slot.name || `Airbnb ${slot.key}`} photo ${photoIndex + 1}`}
                  fill
                  unoptimized
                  sizes="96px"
                  className="object-cover"
                />
                <button
                  type="button"
                  onClick={() => onChange({ images: slot.images.filter((item) => item !== src) })}
                  aria-label={`Remove photo ${photoIndex + 1} from Airbnb ${slot.key}`}
                  className="absolute right-1 top-1 flex size-5 items-center justify-center bg-background/90 text-foreground hover:text-destructive"
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <Input
            id={`listing-${slot.key}-new-photo`}
            type="url"
            inputMode="url"
            value={newPhotoUrl}
            onChange={(event) => setNewPhotoUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addPhoto();
              }
            }}
            placeholder="https://a0.muscache.com/..."
          />
          <Button
            type="button"
            variant="outline"
            onClick={addPhoto}
            disabled={!sanitizeListingPhotoUrl(newPhotoUrl)}
          >
            <Plus className="size-4" /> Add
          </Button>
        </div>
      </div>

      <div className="grid gap-3 border-t border-border pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-semibold">Listing highlights</h3>
          <span className="text-xs text-muted-foreground">One item per line</span>
        </div>
        <Label htmlFor={`safety-${slot.key}`}>Safety &amp; property</Label>
        <textarea id={`safety-${slot.key}`} rows={2}
          className="w-full rounded-md border border-input bg-background p-2 text-sm"
          value={(slot.safety ?? []).join("\n")}
          onChange={event => onChange({ safety: event.target.value.split("\n") })}
        />
        {([
          ["neighborhood", "Neighborhood highlights"], ["property", "Property details"],
          ["booking", "Booking & cancellation"], ["houseRules", "House rules"],
        ] as const).map(([category, label]) => (
          <div key={category} className="grid gap-1">
            <Label htmlFor={`highlights-${slot.key}-${category}`}>{label}</Label>
            <textarea id={`highlights-${slot.key}-${category}`} rows={3}
              className="w-full rounded-md border border-input bg-background p-2 text-sm"
              placeholder="Add one item per line"
              value={(slot.highlights?.[category] ?? []).join("\n")}
              onChange={(event) => onChange({ highlights: { ...(slot.highlights ?? emptyHighlights()), [category]: event.target.value.split("\n") } })}
            />
          </div>
        ))}
      </div>
      <div className="grid gap-2 border-t border-border pt-4">
        <h3 className="font-semibold">Location</h3>
        <p className="text-sm">{slot.locationLabel ?? "Not available yet"}</p>
        {slot.latitude === undefined && slot.longitude === undefined && (
          <p className="text-xs text-muted-foreground">
            Search below to place on map.
          </p>
        )}
        {isValidAirbnbUrl(slot.url) && <a href={airbnbMapUrl(slot.url)} target="_blank" rel="noreferrer" className="text-sm underline">Check Airbnb’s map</a>}
        <Label htmlFor={`location-${slot.key}`}>Find or correct location</Label>
        <PlaceAutocomplete id={`location-${slot.key}`} placeholder="Search hotel name and city, or address"
          onSelect={(place) => onChange({ latitude: place.latitude, longitude: place.longitude, locationLabel: place.formattedAddress, locationSource: "manual" })} />
      </div>

      {children}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        {onRemove && <Button type="button" variant="ghost" onClick={onRemove}>Remove</Button>}
        {slot.url && <a
          href={slot.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-sm underline underline-offset-4"
        >
          {slot.label ? "View listing" : "Check Airbnb page"} <ExternalLink className="size-3.5" />
        </a>}
        <Button
          type="button"
          onClick={onConfirm}
          disabled={!slot.name.trim() || slot.amenities.length === 0}
        >
          Confirm amenities
        </Button>
      </div>
    </Panel>
  );
}

function ListingPhotoCard({
  slot,
  index,
}: {
  slot: ListingSlot;
  index: number;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const visibleImages = slot.images.filter((src) => !failedUrls.includes(src));

  if (visibleImages.length === 0) return null;

  const currentIndex = activeIndex < visibleImages.length ? activeIndex : 0;
  const activeSrc = visibleImages[currentIndex];

  return (
    <article className="overflow-hidden border border-border bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/50 p-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              "data flex size-8 shrink-0 items-center justify-center text-sm font-bold",
              index === 0
                ? "bg-signal text-signal-foreground"
                : "bg-primary text-primary-foreground"
            )}
          >
            {slot.key}
          </span>
          <p className="truncate text-sm font-semibold">{slot.name}</p>
        </div>
        {visibleImages.length > 1 && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={`Previous photo for ${slot.label ?? "Airbnb " + slot.key}`}
              onClick={() =>
                setActiveIndex(
                  (currentIndex - 1 + visibleImages.length) % visibleImages.length
                )
              }
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={`Next photo for ${slot.label ?? "Airbnb " + slot.key}`}
              onClick={() =>
                setActiveIndex((currentIndex + 1) % visibleImages.length)
              }
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        )}
      </div>

      <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
        <Image
          src={activeSrc}
          alt={`${slot.name} photo ${currentIndex + 1}`}
          fill
          unoptimized
          sizes="(max-width: 640px) 100vw, 50vw"
          className="object-cover"
          onError={() =>
            setFailedUrls((prev) =>
              prev.includes(activeSrc) ? prev : [...prev, activeSrc]
            )
          }
        />
      </div>

      {visibleImages.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto border-t border-border p-2">
          {visibleImages.map((src, thumbIndex) => (
            <button
              key={src}
              type="button"
              onClick={() => setActiveIndex(thumbIndex)}
              aria-label={`View photo ${thumbIndex + 1} for Airbnb ${slot.key}`}
              className={cn(
                "relative h-12 w-16 shrink-0 overflow-hidden border bg-muted",
                thumbIndex === currentIndex
                  ? index === 0
                    ? "border-signal ring-2 ring-signal"
                    : "border-primary ring-2 ring-primary"
                  : "border-border opacity-75 hover:opacity-100"
              )}
            >
              <Image
                src={src}
                alt={`${slot.name} thumbnail ${thumbIndex + 1}`}
                fill
                unoptimized
                sizes="64px"
                className="object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

const NO_LOCATIONS: Record<string, LngLat> = {};

export function AmenityResults({
  actions,
  area,
  slots,
  visitPlaces,
  onVisitPlacesChange,
  onEdit,
  onBack,
}: {
  actions?: React.ReactNode;
  area?: {
    transit: ReturnType<typeof useTransitAssessment>;
    airport: ReturnType<typeof useAirportIntelligence>;
  };
  slots: ListingSlot[];
  visitPlaces: PlaceRef[];
  onVisitPlacesChange: (places: PlaceRef[]) => void;
  onEdit?: () => void;
  onBack: () => void;
}) {
  const [share, setShare] = useState<"Link copied" | "Copy failed">();
  useEffect(() => {
    if (!share) return;
    const timer = window.setTimeout(() => setShare(undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [share]);

  const copyLink = async () => {
    try {
      const url = await shareListings(slots.map(slot => ({
        ...slot, url: slot.listing?.url ?? slot.url,
        price: slot.listing?.bookingPrice ?? slot.price,
        rating: slot.listing?.rating?.value ?? slot.rating,
        reviewCount: slot.listing?.reviewCount?.value ?? slot.reviewCount,
      })), visitPlaces);
      await navigator.clipboard.writeText(url);
      setShare("Link copied");
    } catch {
      setShare("Copy failed");
    }
  };
  const comparison = useMemo(
    () => compareGroups(slots.map(slot => normalizeAmenityList(slot.amenities)), amenityKey),
    [slots]
  );
  const locations = useMemo<Record<string, LngLat>>(
    () =>
      Object.fromEntries(
        slots.flatMap((slot) =>
          typeof slot.latitude === "number" &&
          typeof slot.longitude === "number"
            ? [[slot.key, { lat: slot.latitude, lng: slot.longitude }]]
            : []
        )
      ),
    [slots]
  );
  const localTransit = useTransitAssessment(area ? NO_LOCATIONS : locations);
  const transit = area?.transit ?? localTransit;
  const airportLookupLocations = useMemo<Record<string, LngLat>>(
    () =>
      Object.fromEntries(
        Object.entries(locations).filter(
          ([key]) => !slots.find((slot) => slot.key === key)?.sampleAirport
        )
      ),
    [locations, slots]
  );
  const localAirport = useAirportIntelligence(area ? NO_LOCATIONS : airportLookupLocations);
  const airportState = area?.airport ?? localAirport;
  const airports = useMemo<Record<string, AirportIntelligence | null>>(
    () => ({
      ...airportState.airports,
      ...Object.fromEntries(
        slots.flatMap((slot) =>
          slot.sampleAirport ? [[slot.key, slot.sampleAirport]] : []
        )
      ),
    }),
    [airportState.airports, slots]
  );
  const neighborhoodHighlights = useMemo<Record<string, NeighborhoodHighlights>>(
    () => ({
      ...transit.highlights,
      ...Object.fromEntries(
        slots.flatMap((slot) =>
          slot.sampleNeighborhood ? [[slot.key, slot.sampleNeighborhood]] : []
        )
      ),
    }),
    [transit.highlights, slots]
  );
  const photoSlots = slots
    .map((slot, index) => ({ slot, index }))
    .filter(({ slot }) => slot.images.length > 0);
  const uniqueAmenitySlots = slots
    .map((slot, index) => ({
      slot,
      index,
      amenities: comparison.differences[index],
    }))
    .filter((entry) => entry.amenities.length > 0);
  const hasPropertyDetails = slots.some(
    (slot) =>
      propertyDetailItems(slot).length > 0 ||
      Boolean(slot.highlights?.property.some(Boolean))
  );
  const hasAnyLocation =
    Object.keys(locations).length > 0 ||
    slots.some((slot) => Boolean(slot.locationLabel));
  const policies = Object.fromEntries(slots.map(slot => [slot.key, groupPolicies(slot)]));
  const policySections = [
    { key: "arrival", title: "Check-in & checkout", icon: DoorOpen },
    { key: "rules", title: "House rules", icon: ScrollText },
    { key: "safety", title: "Safety & property", icon: ShieldCheck },
    { key: "cancellation", title: "Cancellation policy", icon: CalendarDays },
    { key: "booking", title: "Booking requirements", icon: ClipboardCheck },
  ] as const;
  const rated = slots.flatMap(slot => {
    const rating = slot.listing?.rating?.value ?? slot.rating;
    const reviews = slot.listing?.reviewCount?.value ?? slot.reviewCount;
    return rating && rating > 0 && rating <= 5 ? [{ slot, rating, reviews }] : [];
  });
  const transitSlots = slots.filter(({ key }) => {
    const info = transit.assessments[key];
    return info?.bus != null || info?.train != null;
  });
  const neighborhoodCards = slots
    .map((slot, index) => {
      const highlights = neighborhoodHighlights[slot.key];
      const textItemsList = slot.highlights?.neighborhood.filter(Boolean) ?? [];
      const categories = highlights
        ? [
            { key: "food", label: "Food & cafés", icon: Utensils, value: highlights.food },
            { key: "grocery", label: "Groceries", icon: ShoppingBasket, value: highlights.grocery },
            { key: "parks", label: "Parks & sights", icon: Trees, value: highlights.parksAndSights },
            { key: "nightlife", label: "Nightlife", icon: Martini, value: highlights.nightlife },
          ].filter((category) => category.value.names.length > 0)
        : [];
      return {
        slot,
        index,
        highlights,
        textItemsList,
        categories,
        loading: transit.loading && !highlights && Boolean(locations[slot.key]),
      };
    })
    .filter(
      (card) =>
        card.textItemsList.length > 0 ||
        card.categories.length > 0 ||
        card.loading
    );

  return (
    <div className="flex flex-col gap-4">
      {actions ?? <div className="flex flex-wrap justify-end gap-2">
        {slots.some(slot => slot.source === "sample") && (
          <span className="eyebrow mr-auto self-center">Sample data</span>
        )}
        <Button type="button" onClick={copyLink}>
          {share === "Link copied" ? <Check /> : <Link2 />}
          <span aria-live="polite">{share ?? "Share"}</span>
        </Button>
        {onEdit && <Button type="button" variant="outline" onClick={onEdit}>
          <Pencil className="size-4" /> Edit
        </Button>}
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="size-4" /> {onEdit ? "Go back" : "My comparison"}
        </Button>
      </div>}

      {photoSlots.length > 0 && (
        <section aria-labelledby="photos-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-foreground pb-2">
            <h2 id="photos-heading" className="text-2xl font-bold uppercase tracking-tight">
              Photos
            </h2>
            <PhotoComparison listings={slots} />
          </div>
          <div className={cn("mt-4 grid gap-3", photoSlots.length > 1 && "sm:grid-cols-2")}>
            {photoSlots.map(({ slot, index }) => (
              <ListingPhotoCard key={slot.key} slot={slot} index={index} />
            ))}
          </div>
        </section>
      )}

      {(comparison.common.length > 0 || uniqueAmenitySlots.length > 0) && (
        <section
          aria-label="Amenities comparison"
          className={cn(
            "grid overflow-hidden border-2 border-foreground bg-card",
            uniqueAmenitySlots.length > 1 && "sm:grid-cols-2"
          )}
        >
          {comparison.common.length > 0 && (
            <article
              className={cn(
                "bg-go/[0.04] p-4 sm:p-5",
                uniqueAmenitySlots.length > 0 && "border-b-2 border-foreground",
                uniqueAmenitySlots.length > 1 && "sm:col-span-2"
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
                  <span className="flex size-6 items-center justify-center bg-go text-white">
                    <Check className="size-4" />
                  </span>
                  Common amenities
                </h3>
              </div>
              <AmenityList items={comparison.common} tone="common" />
            </article>
          )}

          <div className={cn("grid", uniqueAmenitySlots.length > 1 && "sm:col-span-2 sm:grid-cols-2")}>
            {uniqueAmenitySlots.map(({ slot, index, amenities }) => (
              <article
                key={slot.key}
                className={cn("min-w-0 p-4 sm:p-5", uniqueAmenitySlots.length > 1 && gridDividers)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={cn(
                        "data flex size-8 shrink-0 items-center justify-center text-sm font-bold",
                        index === 0
                          ? "bg-signal text-signal-foreground"
                          : "bg-primary text-primary-foreground"
                      )}
                    >
                      {slot.key}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold uppercase tracking-wide">
                        {differenceLabel(slot, slots.length)}
                      </h3>
                      {slot.url ? <a
                        href={slot.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                      >
                        <span>{slot.name}</span>
                        <ExternalLink className="mt-0.5 size-3 shrink-0" />
                      </a> : <p className="text-xs">{slot.name}</p>}
                    </div>
                  </div>
                </div>
                <AmenityList
                  items={amenities}
                  tone={index === 0 ? "a" : "b"}
                />
              </article>
            ))}
          </div>
        </section>
      )}

      <PriceComparison listings={slots.map(slot => ({ key: slot.key, name: slot.name, nightly: slot.nightly, estimated: slot.estimatedPrice, url: slot.listing?.url ?? slot.url, price: slot.listing?.bookingPrice ?? slot.price }))} />

      {hasPropertyDetails && (
        <section aria-labelledby="property-details-heading" className="mt-3">
          <div className="border-b-2 border-foreground pb-2">
            <h2
              id="property-details-heading"
              className="text-2xl font-bold uppercase tracking-tight"
            >
              Property details
            </h2>
          </div>
          <div className="mt-4 grid gap-4">
            <ThingsComparison
              title="Space and capacity"
              icon={BedDouble}
              slots={slots}
              values={propertyDetailItems}
            />
            <ThingsComparison
              title="Property highlights"
              icon={Martini}
              slots={slots}
              values={(slot) => slot.highlights?.property.filter(Boolean) ?? []}
            />
          </div>
        </section>
      )}

      {hasAnyLocation && <section aria-labelledby="location-heading" className="mt-3">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-foreground pb-2">
          <h2 id="location-heading" className="text-2xl font-bold uppercase tracking-tight">
            Location
          </h2>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {slots.map((slot, index) => {
            const airport = airports[slot.key];
            return (
            <div key={slot.key} className="flex min-w-0 items-start gap-3 border border-border bg-card p-3">
              <span
                className={cn(
                  "data flex size-8 shrink-0 items-center justify-center text-sm font-bold",
                  index === 0
                    ? "bg-signal text-signal-foreground"
                    : "bg-primary text-primary-foreground"
                )}
              >
                {slot.key}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{slot.name}</p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="size-3" />
                  {slot.locationLabel ?? "Location unavailable"}
                </p>
                {slot.latitude === undefined && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Choose Edit to add a location
                  </p>
                )}
                {isValidAirbnbUrl(slot.url) && <a href={airbnbMapUrl(slot.url)} target="_blank" rel="noreferrer" className="text-xs underline">View Airbnb map</a>}
                {airport ? (
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium">
                    <Plane className="size-3 text-signal" />
                    {airport.distanceKm} km · {airport.source === "estimate" ? "~" : ""}
                    {airport.driveMinutes} min to {airport.airport.iata ?? airport.airport.name}
                  </p>
                ) : airportState.loading && locations[slot.key] ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Calculating airport distance…
                  </p>
                ) : null}
              </div>
            </div>
            );
          })}
        </div>

        <div className="mt-3 border border-border bg-card p-3">
          <Label htmlFor="comparison-visit-place" className="text-sm font-bold uppercase tracking-wide">
            Places to visit
          </Label>
          <div className="mt-2">
            <PlaceAutocomplete
              id="comparison-visit-place"
              placeholder="Search and add a place…"
              clearOnSelect
              onSelect={(place) => {
                setShare(undefined);
                if (visitPlaces.some((current) => current.id === place.id)) return;
                onVisitPlacesChange([...visitPlaces, place]);
              }}
            />
          </div>
          {visitPlaces.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {visitPlaces.map((place) => (
                <div
                  key={place.id}
                  className="flex min-w-0 items-center gap-2"
                >
                  <span className="min-w-0 truncate text-xs font-medium">
                    📍 {place.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShare(undefined);
                      onVisitPlacesChange(visitPlaces.filter(current => current.id !== place.id));
                    }}
                    aria-label={`Remove ${place.name}`}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {Object.keys(locations).length > 0 && (
          <div className="mt-2">
            <ComparisonLocationMap
              airports={airports}
              airportErrors={airportState.errors}
              airportLoading={airportState.loading}
              visitPlaces={visitPlaces}
              points={slots.map((slot) => ({
                label: slot.label,
                key: slot.key,
                name: slot.name,
                url: slot.url,
                latitude: slot.latitude,
                longitude: slot.longitude,
                locationLabel: slot.locationLabel,
              }))}
            />
          </div>
        )}
      </section>}

      {transitSlots.length > 0 && (
        <section aria-labelledby="transit-heading" className="mt-3">
          <h2 id="transit-heading" className="border-b-2 border-foreground pb-2 text-2xl font-bold uppercase tracking-tight">
            Transit
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {transitSlots.map(({ key, label }) => {
              const { bus, train } = transit.assessments[key];
              return (
                <div key={key} className={cn("space-y-2 text-sm", key === "B" && "sm:col-start-2")}>
                  <h3 className="eyebrow">{label ?? `Airbnb ${key}`}</h3>
                  {bus != null && (
                    <p className="flex items-center gap-2">
                      <Bus aria-hidden className="size-4 text-signal" />
                      Bus stop · {bus} m away
                    </p>
                  )}
                  {train != null && (
                    <p className="flex items-center gap-2">
                      <TrainFront aria-hidden className="size-4 text-signal" />
                      Train station · {train} m away
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {neighborhoodCards.length > 0 && (
        <section aria-labelledby="neighborhood-heading" className="mt-3">
          <div className="border-b-2 border-foreground pb-2">
            <h2
              id="neighborhood-heading"
              className="text-2xl font-bold uppercase tracking-tight"
            >
              Neighborhood highlights
            </h2>
          </div>

          <div className={cn("mt-4 grid gap-3", neighborhoodCards.length > 1 && "sm:grid-cols-2")}>
            {neighborhoodCards.map(({ slot, index, highlights, textItemsList, categories, loading }) => (
              <article key={slot.key} className="overflow-hidden border border-border bg-card">
                <div className="flex items-center gap-3 border-b border-border bg-muted/50 p-3">
                  <span
                    className={cn(
                      "data flex size-8 shrink-0 items-center justify-center text-sm font-bold",
                      index === 0
                        ? "bg-signal text-signal-foreground"
                        : "bg-primary text-primary-foreground"
                    )}
                  >
                    {slot.key}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{slot.name}</p>
                    {highlights && categories.length > 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Within {highlights.radiusMeters} m
                      </p>
                    ) : null}
                  </div>
                </div>

                {textItemsList.length > 0 && (
                  <div className={cn("p-4", (categories.length > 0 || loading) && "border-b border-border")}>
                    <StructuredHighlightList
                      items={textItemsList}
                      tone={index === 0 ? "a" : "b"}
                    />
                  </div>
                )}
                {loading ? (
                  <p className="flex min-h-32 items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Checking nearby places…
                  </p>
                ) : categories.length > 0 ? (
                  <div className={cn("grid", categories.length > 1 && "grid-cols-2")}>
                    {categories.map((category, categoryIndex) => {
                      const Icon = category.icon;
                      const isTwoCols = categories.length > 1;
                      const hasBottomRow = isTwoCols && categories.length > 2 && categoryIndex < 2;
                      return (
                        <div
                          key={category.key}
                          className={cn(
                            "min-w-0 p-3",
                            isTwoCols && categoryIndex % 2 === 0 && "border-r border-border",
                            hasBottomRow && "border-b border-border"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-semibold">
                              <Icon className="size-3.5 text-signal" /> {category.label}
                            </span>
                          </div>
                          <ul className="mt-1.5 space-y-0.5 text-[11px] text-muted-foreground">
                            {category.value.names.map((name) => (
                              <li key={name} className="flex items-start gap-1.5">
                                <span className="mt-1.5 size-1 shrink-0 bg-muted-foreground/60" aria-hidden />
                                <span className="min-w-0 break-words">{name}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      )}

      {(rated.length > 0 || policySections.some(({ key }) =>
        slots.some(slot => policies[slot.key][key].length > 0)
      )) && (
        <section aria-labelledby="things-to-know-heading" className="mt-3">
          <h2 id="things-to-know-heading" className="border-b-2 border-foreground pb-2 text-2xl font-bold uppercase tracking-tight">
            Things to know
          </h2>
          <div className="mt-4 grid gap-4">
            {rated.length > 0 && (
              <article className="border-2 border-foreground bg-card">
                <h3 className="flex items-center gap-2 border-b-2 border-foreground bg-muted/50 px-4 py-3 text-sm font-bold uppercase tracking-wide">
                  <Star className="size-4 text-signal" /> Guest ratings
                </h3>
                <div className={cn("grid", rated.length > 1 && "sm:grid-cols-2")}>
                  {rated.map(({ slot, rating, reviews }) => (
                    <div key={slot.key} className={cn("min-w-0 p-4", rated.length > 1 && gridDividers)}>
                      <h4 className="truncate text-sm font-semibold" title={slot.name}>{slot.name}</h4>
                      <p className="mt-2 flex flex-wrap items-baseline gap-2">
                        <strong className="text-xl">{rating.toFixed(2)} / 5</strong>
                        {reviews != null && reviews > 0 && (
                          <span className="text-sm text-muted-foreground">{reviews.toLocaleString("en-US")} {reviews === 1 ? "review" : "reviews"}</span>
                        )}
                      </p>
                    </div>
                  ))}
                </div>
              </article>
            )}
            {policySections.map(({ key, title, icon }) => (
              <ThingsComparison key={key} title={title} icon={icon} slots={slots}
                values={slot => policies[slot.key][key]} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const COMPARE_STORAGE_KEY = "scoutstay-compare-draft-v1";

function sampleSlots(status: "review" | "confirmed") {
  return sampleAirbnbData.map<ListingSlot>((sample) => ({
    key: sample.key as "A" | "B",
    url: sample.url,
    status,
    name: sample.name,
    rating: sample.rating,
    reviewCount: sample.reviewCount,
    safety: sample.safety,
    price: sample.price,
    amenities: normalizeAmenityList(sample.amenities),
    source: "sample" as const,
    latitude: sample.latitude,
    longitude: sample.longitude,
    locationLabel: sample.locationLabel,
    highlights: sample.highlights as ListingHighlights,
    bookingRequirements: sample.bookingRequirements,
    houseRules: sample.houseRules,
    sampleAirport: sample.airport as AirportIntelligence,
    sampleNeighborhood:
      sample.neighborhoodHighlights as NeighborhoodHighlights,
    maxGuests: sample.maxGuests,
    bedrooms: sample.bedrooms,
    beds: sample.beds,
    bathrooms: sample.bathrooms,
    images: [],
  })) as [ListingSlot, ListingSlot];
}

function SampleResults() {
  const [slots] = useState(() => sampleSlots("confirmed"));
  const [places, setPlaces] = useState<PlaceRef[]>([]);
  return <AmenityResults slots={slots} visitPlaces={places} onVisitPlacesChange={setPlaces}
    onBack={() => { window.location.hash = ""; }} />;
}

export function CompareForm() {
  const [hash, setHash] = useState<string>();
  useEffect(() => {
    const sync = () => setHash(location.hash);
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  if (hash === undefined) return <p className="eyebrow">Loading comparison…</p>;
  if (hash === "#sample") return <SampleResults />;
  if (hash.startsWith("#stays=")) return <SharedResults key={hash} token={hash.slice(7)} />;
  return <LocalComparison />;
}

function SharedResults({ token }: { token: string }) {
  const [slots, setSlots] = useState<[ListingSlot, ListingSlot] | null>();
  const [places, setPlaces] = useState<PlaceRef[]>([]);
  useEffect(() => {
    let active = true;
    void readListings(token).then(data => {
      if (!active) return;
      if (!data) return setSlots(null);
      setPlaces(data.places);
      setSlots([{ ...data.a, key: "A", status: "confirmed" }, { ...data.b, key: "B", status: "confirmed" }]);
    });
    return () => { active = false; };
  }, [token]);
  if (slots === undefined) return <p>Loading shared comparison…</p>;
  if (!slots) return <p>This comparison link is incomplete or invalid. <button className="underline" onClick={() => { window.location.hash = ""; }}>Open my comparison</button></p>;
  return <AmenityResults slots={slots} visitPlaces={places} onVisitPlacesChange={setPlaces}
    onBack={() => { window.location.hash = ""; }} />;
}

function LocalComparison() {
  const [trip, setTrip] = useState({ checkIn: "", checkOut: "", guests: "1", currency: "USD" });
  const [slots, setSlots] = useState<[ListingSlot, ListingSlot]>([
    initialSlot("A"),
    initialSlot("B"),
  ]);
  const [formError, setFormError] = useState<string | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [visitPlaces, setVisitPlaces] = useState<PlaceRef[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(COMPARE_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as {
          trip?: typeof trip;
          slots?: ListingSlot[];
          showResults?: boolean;
          visitPlaces?: PlaceRef[];
        };
        if (saved.trip) setTrip(saved.trip);
        if (Array.isArray(saved.slots) && saved.slots.length === 2) {
          const restored = saved.slots.map((slot) => ({
            ...slot,
            images: Array.isArray(slot.images) ? slot.images : [],
            status: slot.status === "loading" ? ("idle" as const) : slot.status,
          })) as [ListingSlot, ListingSlot];
          setSlots(restored);
          if (saved.showResults && restored.every((slot) => slot.status === "confirmed")) {
            setShowResults(true);
          }
        }
        if (Array.isArray(saved.visitPlaces)) setVisitPlaces(saved.visitPlaces);
      }
    } catch {
      /* Ignore malformed local draft state. */
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (slots.some((slot) => slot.status === "loading")) return;
    try {
      window.localStorage.setItem(
        COMPARE_STORAGE_KEY,
        JSON.stringify({ trip, slots, showResults, visitPlaces })
      );
    } catch {
      /* Ignore storage quota errors. */
    }
  }, [hydrated, trip, slots, showResults, visitPlaces]);

  const updateSlot = (index: 0 | 1, patch: Partial<ListingSlot>) => {
    setSlots((current) => {
      const next = [...current] as [ListingSlot, ListingSlot];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  };

  const importSlot = async (index: 0 | 1, url: string) => {
    if (!stayNights(trip.checkIn, trip.checkOut) || !Number.isInteger(Number(trip.guests)) || Number(trip.guests) < 1 || Number(trip.guests) > 16) {
      setFormError("Choose check-in and checkout dates and 1–16 adults before importing.");
      return;
    }
    updateSlot(index, {
      url: url.trim(),
      status: "loading",
      listing: undefined,
      rating: undefined,
      reviewCount: undefined,
      price: undefined,
      safety: undefined,
      highlights: undefined,
      locationSource: undefined,
      name: "",
      amenities: [],
      error: undefined,
      latitude: undefined,
      longitude: undefined,
      locationLabel: undefined,
      bookingRequirements: [],
      houseRules: [],
      sampleAirport: undefined,
      sampleNeighborhood: undefined,
      maxGuests: undefined,
      bedrooms: undefined,
      beds: undefined,
      bathrooms: undefined,
      images: [],
    });
    try {
      const response = await fetch("/api/scrape-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), checkIn: trip.checkIn, checkOut: trip.checkOut, adults: Number(trip.guests), currency: trip.currency }),
      });
      const result = (await response.json()) as ScrapeResult;
      if (!result.ok) {
        updateSlot(index, { status: "error", error: result.error });
        return;
      }
      updateSlot(index, {
        status: "review",
        listing: result.listing,
        safety: result.listing.safety,
        highlights: result.listing.highlights,
        locationSource: result.listing.locationSource,
        name: result.listing.name.value ?? `Airbnb ${index === 0 ? "A" : "B"}`,
        amenities: normalizeAmenityList(result.listing.amenities.value),
        source: "firecrawl",
        latitude: result.listing.latitude.value ?? undefined,
        longitude: result.listing.longitude.value ?? undefined,
        locationLabel:
          result.listing.city.value ?? undefined,
        bookingRequirements: [
          ...textItems(result.listing.checkInInfo.value),
          ...textItems(result.listing.cancellationInfo.value),
        ],
        houseRules: textItems(result.listing.houseRules.value),
        maxGuests: result.listing.maxGuests.value ?? undefined,
        bedrooms: result.listing.bedrooms.value ?? undefined,
        beds: result.listing.beds.value ?? undefined,
        bathrooms: result.listing.bathrooms.value ?? undefined,
        images: result.listing.images.value,
      });
    } catch {
      updateSlot(index, {
        status: "error",
        error: "ScoutStay could not reach the Firecrawl import endpoint.",
      });
    }
  };

  const importBoth = async () => {
    setFormError(null);
    const [a, b] = slots;
    if (!isValidAirbnbUrl(a.url) || !isValidAirbnbUrl(b.url)) {
      setFormError("Enter two valid Airbnb room links before importing.");
      return;
    }
    if (canonicalUrl(a.url) === canonicalUrl(b.url)) {
      setFormError("Airbnb A and Airbnb B must be different listings.");
      return;
    }
    await Promise.all([importSlot(0, a.url), importSlot(1, b.url)]);
  };

  const returnToForm = (review: boolean) => {
    setShowResults(false);
    requestAnimationFrame(() => {
      if (review) document.getElementById("review-heading")?.scrollIntoView();
      else window.scrollTo(0, 0);
    });
  };

  const loadSampleData = () => {
    const { checkIn, checkOut, guests, currency } = sampleAirbnbData[0].price;
    setTrip({ checkIn, checkOut, guests: String(guests), currency });
    setSlots(sampleSlots("review"));
    setFormError(null);
    setShowResults(false);
    setVisitPlaces([]);
  };

  if (showResults) {
    return (
      <AmenityResults
        slots={slots}
        visitPlaces={visitPlaces}
        onVisitPlacesChange={setVisitPlaces}
        onEdit={() => returnToForm(true)}
        onBack={() => returnToForm(false)}
      />
    );
  }

  const changeTrip = (patch: Partial<typeof trip>) => {
    setTrip(current => ({ ...current, ...patch }));
    setSlots(current => current.map(slot => ({ ...slot, status: "idle", listing: undefined })) as [ListingSlot, ListingSlot]);
    setFormError(null);
  };
  const hasImportState = slots.some((slot) => slot.status !== "idle");
  const canCompare = slots.every((slot) => slot.status === "confirmed");
  const importing = slots.some((slot) => slot.status === "loading");

  return (
    <div className="flex flex-col gap-8">
      <section className="panel p-5 sm:p-6" aria-labelledby="listing-links-heading">
        <div className="border-b border-border pb-4">
          <p className="eyebrow">Step 01</p>
          <h2 id="listing-links-heading" className="mt-1 text-xl font-bold uppercase tracking-wide">
            Paste two Airbnb links
          </h2>
        </div>

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          {slots.map((slot, index) => {
            const valid = isValidAirbnbUrl(slot.url);
            return (
              <div key={slot.key} className="grid gap-2">
                <Label htmlFor={`airbnb-${slot.key}-url`}>Airbnb {slot.key}</Label>
                <div className="relative">
                  <Input
                    id={`airbnb-${slot.key}-url`}
                    type="url"
                    inputMode="url"
                    placeholder="https://www.airbnb.com/rooms/12345678"
                    value={slot.url}
                    disabled={importing}
                    aria-invalid={slot.url.length > 0 && !valid}
                    onChange={(event) => {
                      if (!trip.checkIn && !trip.checkOut) {
                        try {
                          const link = new URL(event.target.value);
                          const checkIn = link.searchParams.get("check_in") ?? "";
                          const checkOut = link.searchParams.get("check_out") ?? "";
                          if (stayNights(checkIn, checkOut)) setTrip(current => ({ ...current, checkIn, checkOut }));
                        } catch { /* Keep the date inputs editable for incomplete URLs. */ }
                      }
                      updateSlot(index as 0 | 1, {
                        url: event.target.value,
                        status: "idle",
                        listing: undefined,
                        rating: undefined,
                        reviewCount: undefined,
                        price: undefined,
                        safety: undefined,
                        name: "",
                        amenities: [],
                        error: undefined,
                        source: undefined,
                        latitude: undefined,
                        longitude: undefined,
                        locationLabel: undefined,
                        bookingRequirements: [],
                        houseRules: [],
                        sampleAirport: undefined,
                        sampleNeighborhood: undefined,
                        maxGuests: undefined,
                        bedrooms: undefined,
                        beds: undefined,
                        bathrooms: undefined,
                        images: [],
                      });
                      setFormError(null);
                    }}
                    className={cn("pr-9", valid && "border-go")}
                  />
                  {valid && <Check className="pointer-events-none absolute inset-y-0 right-2 my-auto size-4 text-go" />}
                </div>
                {slot.url.length > 0 && !valid && (
                  <p className="text-xs text-destructive">Use an Airbnb room link or official abnb.me short link.</p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="grid gap-2"><Label htmlFor="trip-check-in">Check-in</Label>
            <Input id="trip-check-in" type="date" value={trip.checkIn} disabled={importing} onChange={event => changeTrip({ checkIn: event.target.value })} /></div>
          <div className="grid gap-2"><Label htmlFor="trip-check-out">Checkout</Label>
            <Input id="trip-check-out" type="date" min={trip.checkIn || undefined} value={trip.checkOut} disabled={importing} onChange={event => changeTrip({ checkOut: event.target.value })} /></div>
          <div className="grid gap-2"><Label htmlFor="trip-guests">Adults</Label>
            <Input id="trip-guests" type="number" min="1" max="16" step="1" value={trip.guests} disabled={importing} onChange={event => changeTrip({ guests: event.target.value })} /></div>
          <div className="grid gap-2"><Label htmlFor="trip-currency">Currency</Label>
            <select id="trip-currency" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={trip.currency} disabled={importing} onChange={event => changeTrip({ currency: event.target.value })}>
              {["USD", "EUR", "GBP", "CAD", "AUD", "INR"].map(currency => <option key={currency}>{currency}</option>)}
            </select></div>
        </div>

        {formError && (
          <p className="mt-4 flex items-center gap-2 text-sm text-destructive" role="alert">
            <TriangleAlert className="size-4" /> {formError}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <Button type="button" size="lg" onClick={() => void importBoth()} disabled={importing}>
            {importing ? <Loader2 className="size-4 animate-spin" /> : null}
            {importing ? "Importing listings" : hasImportState ? "Import both again" : "Import both listings"}
          </Button>
          <Button type="button" size="lg" variant="outline" onClick={loadSampleData} disabled={importing}>
            Load sample data
          </Button>
        </div>
      </section>

      {hasImportState && (
        <section aria-labelledby="review-heading">
          <div className="mb-4 border-b-2 border-foreground pb-2">
            <p className="eyebrow">Step 02</p>
            <h2 id="review-heading" className="scroll-mt-20 mt-1 text-xl font-bold uppercase tracking-wide">
              Review extracted amenities
            </h2>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {slots.map((slot, index) => (
              <AmenityReviewCard
                key={slot.key}
                slot={slot}
                onChange={(patch) => updateSlot(index as 0 | 1, patch)}
                onConfirm={() => updateSlot(index as 0 | 1, { status: "confirmed", name: slot.name.trim() })}
                onRetry={() => void importSlot(index as 0 | 1, slot.url)}
                onManual={() =>
                  updateSlot(index as 0 | 1, {
                    status: "review",
                    listing: undefined,
                    name: `Airbnb ${slot.key}`,
                    amenities: [],
                    images: [],
                    source: "manual",
                  })
                }
              />
            ))}
          </div>
        </section>
      )}

      {hasImportState && (
        <section className="flex flex-col gap-3 border-t-2 border-foreground pt-6">
          <Button type="button" size="lg" disabled={!canCompare} onClick={() => setShowResults(true)}>
            Compare reviewed amenities
          </Button>
          {!canCompare && (
            <p className="text-center text-sm text-muted-foreground" aria-live="polite">
              Review and confirm both amenity lists to continue.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
