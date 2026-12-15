"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Sparkles } from "lucide-react";

import { AmenityReviewCard, type ListingSlot } from "@/components/compare-form";
import { normalizeAmenityList } from "@/lib/amenity-comparison";
import { isValidAirbnbUrl, normalizedToStayListing } from "@/lib/listing-normalizer";
import { facilityLabel } from "@/lib/facilities";
import { stayNights, withBookingDates } from "@/lib/booking-price";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResultsDashboard } from "@/components/results-dashboard";
import { SavedComparisonsList } from "@/components/saved-comparisons-list";
import type { ScrapeResult } from "@/lib/scrape-types";
import { ImportCard, ScrapeListingPanel, type ImportJob } from "@/components/scrape-listing-panel";
import { StayListingFields } from "@/components/stay-listing-fields";
import { TripIntakeFlow } from "@/components/trip-intake-flow";
import { Button } from "@/components/ui/button";
import { SAMPLE_STAYS } from "@/lib/mock-data";
import type { ScoreWeights } from "@/lib/scoring";
import {
  readSharedComparison,
  toComparisonRequest,
} from "@/lib/share-comparison";
import {
  createSampleTripContext,
  deriveWeightsFromContext,
  guestsForGroup,
  tripGroupToTravelerType,
  type TripContext,
} from "@/lib/trip-intake";
import {
  MAX_STAYS,
  MIN_STAYS,
  type ComparisonRequest,
  type StayListing,
} from "@/lib/types";

function createEmptyStay(id: string = crypto.randomUUID()): StayListing {
  return {
    id,
    name: "",
    url: "",
    platform: "airbnb",
    pricePerNight: "",
    address: "",
    notes: "",
  };
}

function prepareReview(stay: StayListing): StayListing {
  if (!stay.amenities && !stay.facilities?.length) return stay;
  const items = stay.amenities ?? (stay.facilities ?? []).map(facilityLabel);
  return { ...stay, amenities: normalizeAmenityList(items) };
}

/** Full trip-decision workflow, separate from the focused amenity comparison. */
export function DecisionWorkspace() {
  const [phase, setPhase] = useState<"intake" | "stays">("intake");
  const [tripContext, setTripContext] = useState<TripContext | null>(null);
  const [stays, setStays] = useState<StayListing[]>([]);
  const invalidDates = !!(tripContext?.checkIn || tripContext?.checkOut) &&
    !stayNights(tripContext?.checkIn ?? "", tripContext?.checkOut ?? "");
  const [jobs, setJobs] = useState<Record<string, ImportJob>>({});
  const requests = useRef(new Map<string, AbortController>());
  const pending = Object.values(jobs).some(job => !job.listing);
  const canGenerate = !invalidDates && !pending && stays.length >= MIN_STAYS &&
    stays.every(stay => stay.name.trim());
  const loading = Object.values(jobs).some(job => !job.error && !job.listing);
  const full = stays.length >= MAX_STAYS;

  useEffect(() => {
    const active = requests.current;
    return () => active.forEach(controller => controller.abort());
  }, []);

  const [submitted, setSubmitted] = useState<ComparisonRequest | null>(null);
  const [loadedWeights, setLoadedWeights] = useState<ScoreWeights | null>(null);
  const [shareError, setShareError] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const updateStay = (
    id: string,
    patch: Partial<Omit<StayListing, "id">>
  ) => {
    setStays((current) =>
      current.map((stay) => (stay.id === id ? { ...stay, ...patch } : stay))
    );
  };

  const addStay = () => {
    setStays((current) =>
      current.length < MAX_STAYS ? [...current, createEmptyStay()] : current
    );
  };

  const clearJob = (id: string) => {
    requests.current.get(id)?.abort();
    requests.current.delete(id);
    setJobs(current => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const removeStay = (id: string) => {
    clearJob(id);
    setStays(current => current.filter(stay => stay.id !== id));
  };

  const importListing = async (url: string, retryId?: string) => {
    if (!tripContext?.checkIn || !tripContext.checkOut || invalidDates || (!retryId && full)) return;
    const id = retryId ?? crypto.randomUUID();
    if (!retryId) {
      const stay = { ...createEmptyStay(id), url };
      setStays(current => [...current, stay]);
    }
    requests.current.get(id)?.abort();
    const controller = new AbortController();
    requests.current.set(id, controller);
    setJobs(current => ({ ...current, [id]: { url } }));
    let job: ImportJob;
    try {
      const response = await fetch("/api/scrape-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          url,
          checkIn: tripContext?.checkIn ?? undefined,
          checkOut: tripContext?.checkOut ?? undefined,
          adults: guestsForGroup(tripContext?.travelGroup ?? null),
        }),
      });
      const result: ScrapeResult = await response.json();
      job = result.ok ? { url, listing: result.listing } : { url, error: result.error };
    } catch {
      job = { url, error: "Couldn’t import this listing. Try again." };
    }
    if (controller.signal.aborted) return;
    requests.current.delete(id);
    if (job.listing) {
      const imported = normalizedToStayListing(job.listing, id);
      updateStay(id, prepareReview(imported));
    }
    setJobs(current => ({ ...current, [id]: job }));
  };

  const loadComparison = (
    request: ComparisonRequest,
    weights: ScoreWeights
  ) => {
    setStays(request.stays.map(prepareReview));
    setTripContext(request.tripContext ?? null);
    setLoadedWeights(weights);
    setSubmitted(request);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    if (!window.location.search.includes("data=")) return;
    let active = true;
    setRestoring(true);
    readSharedComparison(window.location.search)
      .then((shared) => {
        if (active && !shared) setShareError(true);
        if (active && shared) {
          const request = toComparisonRequest(shared);
          setStays(request.stays.map(prepareReview));
          setTripContext(request.tripContext ?? null);
          setLoadedWeights(shared.weights);
          setSubmitted(request);
        }
      })
      .finally(() => {
        if (active) setRestoring(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const completeIntake = (context: TripContext) => {
    setTripContext(context);
    setPhase("stays");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const useSampleTrip = () => {
    const context = createSampleTripContext();
    const sampleStays = SAMPLE_STAYS.map((sample) => ({
      ...sample,
      id: crypto.randomUUID(),
    }));
    setTripContext(context);
    setStays(sampleStays.map(prepareReview));
    setLoadedWeights(deriveWeightsFromContext(context));
    setSubmitted({
      travelerType: tripGroupToTravelerType(context.travelGroup),
      stays: sampleStays,
      tripContext: context,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const generateBriefing = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!tripContext || !canGenerate) return;
    setLoadedWeights(deriveWeightsFromContext(tripContext));
    setSubmitted({
      travelerType: tripGroupToTravelerType(tripContext.travelGroup),
      stays: stays.map(stay => ({ ...stay, name: stay.name.trim() })),
      tripContext,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (submitted) {
    return (
      <ResultsDashboard
        request={submitted}
        initialWeights={loadedWeights ?? undefined}
        onEdit={tripContext ? () => {
          setSubmitted(null);
          setPhase("stays");
          window.scrollTo(0, 0);
        } : undefined}
        onStartOver={() => {
          setSubmitted(null);
          setLoadedWeights(null);
          setTripContext(submitted.tripContext ?? null);
          window.scrollTo(0, 0);
          setPhase("intake");
        }}
      />
    );
  }

  if (restoring) {
    return (
      <div className="flex flex-col gap-4" aria-live="polite">
        <div className="h-8 w-2/3 animate-pulse bg-muted" />
        <div className="h-40 w-full animate-pulse bg-muted" />
        <p className="eyebrow text-center">Loading shared briefing…</p>
      </div>
    );
  }

  if (shareError) return (
    <p role="alert">This shared brief could not be opened. <a className="underline" href="/brief">Start a new brief</a></p>
  );

  if (phase === "intake") {
    return (
      <div className="flex flex-col gap-8">
        <SavedComparisonsList onLoad={loadComparison} />
        <TripIntakeFlow
          initialContext={tripContext ?? undefined}
          onComplete={completeIntake}
          onUseSample={useSampleTrip}
        />
      </div>
    );
  }

  if (!tripContext) return null;

  const changeDates = (patch: Partial<Pick<TripContext, "checkIn" | "checkOut">>) => {
    const next = { ...tripContext, ...patch };
    setTripContext(next);
    setStays(current => current.map(stay => {
      if (stay.platform !== "airbnb" || !stay.url) return stay;
      if (!isValidAirbnbUrl(stay.url)) return { ...stay, bookingPrice: null, pricePerNight: "" };
      const url = new URL(stay.url);
      url.searchParams.delete("check_in");
      url.searchParams.delete("check_out");
      return { ...stay, bookingPrice: null, pricePerNight: "", url: withBookingDates(url.href, {
        checkIn: next.checkIn ?? undefined, checkOut: next.checkOut ?? undefined,
      }) };
    }));
  };

  return (
    <form onSubmit={generateBriefing} className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-foreground pb-2">
          <div>
            <p className="eyebrow">Step 01</p>
            <h2 className="mt-1 text-xl font-bold uppercase tracking-wide">Add stays</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={() => setPhase("intake")}>
              <Pencil /> Edit trip
            </Button>
            {!stays.length && (
              <Button type="button" variant="outline" onClick={() => {
                const samples = SAMPLE_STAYS.map(stay => ({ ...stay, id: crypto.randomUUID() }));
                setStays(samples.map(prepareReview));
              }}>
                <Sparkles /> Load sample data
              </Button>
            )}
          </div>
        </div>
        <ScrapeListingPanel urls={stays.map(stay => stay.url)} disabled={full} onImport={importListing}
          dates={tripContext} onDates={changeDates} locked={loading} />
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="outline" onClick={addStay} disabled={full}>
            <Plus /> Add manually
          </Button>
          <span className="text-sm text-muted-foreground">{stays.length} of {MAX_STAYS} stays</span>
        </div>
      </section>

      {stays.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="border-b-2 border-foreground pb-2">
            <p className="eyebrow">Step 02</p>
            <h2 className="mt-1 text-xl font-bold uppercase tracking-wide">Review extracted amenities</h2>
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {stays.map((stay, index) => {
              const job = jobs[stay.id];
              const key = "ABCDE"[index] as ListingSlot["key"];
              const label = stay.platform === "airbnb" ? `Airbnb ${key}` : `Stay ${key}`;
              if (job && !job.listing) return (
                <ImportCard
                  key={stay.id}
                  label={label}
                  job={job}
                  onRetry={() => void importListing(stay.url, stay.id)}
                  onCancel={() => removeStay(stay.id)}
                  onManual={() => clearJob(stay.id)}
                />
              );
              if (stay.amenities !== undefined) return (
                <AmenityReviewCard
                  key={stay.id}
                  slot={{
                    key, label, name: stay.name, url: stay.url, listing: job?.listing,
                    status: "review",
                    amenities: stay.amenities,
                    images: [], bookingRequirements: [], houseRules: [],
                  }}
                  onRemove={() => removeStay(stay.id)}
                  onChange={({ name }) => updateStay(stay.id, { name })}
                >
                  <div className="grid gap-2 border-t border-border pt-4">
                    <Label htmlFor={`nightly-${stay.id}`}>Price per night (USD)</Label>
                    <Input id={`nightly-${stay.id}`} type="number" min="0" step="0.01" placeholder="Optional"
                      value={stay.pricePerNight}
                      onChange={event => updateStay(stay.id, { pricePerNight: event.target.value, bookingPrice: null })} />
                  </div>
                </AmenityReviewCard>
              );
              return (
                <StayListingFields
                  key={stay.id}
                  index={index}
                  stay={stay}
                  onChange={updateStay}
                  onRemove={removeStay}
                  canRemove
                />
              );
            })}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3 border-t-2 border-foreground pt-6">
        <Button type="submit" size="lg" disabled={!canGenerate}>
          Generate decision brief
        </Button>
        {stays.length < MIN_STAYS && <p className="text-center text-sm text-muted-foreground">Add at least two stays.</p>}
      </section>
    </form>
  );
}
