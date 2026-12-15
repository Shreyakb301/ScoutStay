"use client";

import { useMemo, useState } from "react";
import { AmenityResults, type ListingSlot } from "@/components/compare-form";
import { facilityLabel } from "@/lib/facilities";
import { nearestTransit } from "@/lib/distances";
import { calculateNights, calculateTripCost } from "@/lib/trip-cost";
import { guestsForGroup } from "@/lib/trip-intake";
import type { NeighborhoodHighlights } from "@/hooks/use-transit-assessment";
import type { LocationIntelligence, NearbyCategory } from "@/lib/types";
import { ArrowLeft, Pencil } from "lucide-react";

import { BriefingSection, StatusTag } from "@/components/briefing";
import { Button } from "@/components/ui/button";
import { AirportIntelligence, bestAirportStay } from "@/components/airport-intelligence";
import { ExplainableScoreBreakdown } from "@/components/explainable-score-breakdown";
import { ExportReportButton } from "@/components/export-report-button";
import { EvidenceStayMatch } from "@/components/evidence-stay-match";
import { ListingScoreCard } from "@/components/listing-score-card";
import { NearbyIntelligence } from "@/components/nearby-intelligence";
import { ProsConsCard } from "@/components/pros-cons-card";
import { RankingTable } from "@/components/ranking-table";
import { RecommendationPanel } from "@/components/recommendation-panel";
import { RiskAssessment } from "@/components/risk-assessment";
import { SaveComparisonButton } from "@/components/save-comparison-button";
import { ShareComparisonButton } from "@/components/share-comparison-button";
import { TravelTimeMatrix } from "@/components/travel-time-matrix";
import { TripCostComparison } from "@/components/trip-cost-comparison";
import { AiDecisionBrief } from "@/components/ai-decision-brief";
import {
  deriveProfileFromContext,
  UserTripProfileEditor,
} from "@/components/user-trip-profile";
import { VerdictBadge } from "@/components/verdict-badge";
import { useAirportIntelligence } from "@/hooks/use-airport-intelligence";
import { useGeocodedStays } from "@/hooks/use-geocoded-stays";
import { useNearbyPlaces } from "@/hooks/use-nearby-places";
import { DEFAULT_NEARBY_RADIUS_M } from "@/lib/nearby-places";

import {
  scoreComparison,
  TRAVELER_DEFAULT_WEIGHTS,
  type ScoreWeights,
} from "@/lib/scoring";
import type { ComparisonRequest, UserTripProfile } from "@/lib/types";

interface ResultsDashboardProps {
  request: ComparisonRequest;
  initialWeights?: ScoreWeights;
  onStartOver: () => void;
  onEdit?: () => void;
}

export function ResultsDashboard({
  request,
  initialWeights,
  onStartOver,
  onEdit,
}: ResultsDashboardProps) {
  // Resolve coordinates (stored or geocoded), then pull real OpenStreetMap
  // nearby-place signals for each located stay. Scores start from the mock
  // engine and refine in place once the live data lands.
  const { locations } = useGeocodedStays(request.stays);
  const [nearbyRadius, setNearbyRadius] = useState(DEFAULT_NEARBY_RADIUS_M);
  const {
    intelligence,
    errors: nearbyErrors,
    loading: nearbyLoading,
  } = useNearbyPlaces(locations, request.travelerType, nearbyRadius);
  const airportState = useAirportIntelligence(locations);
  const {
    airports,
    errors: airportErrors,
    loading: airportsLoading,
  } = airportState;

  const [weights] = useState<ScoreWeights>(
    () => initialWeights ?? TRAVELER_DEFAULT_WEIGHTS[request.travelerType]
  );

  const result = useMemo(
    () => scoreComparison(request, intelligence, airports, weights),
    [request, intelligence, airports, weights]
  );

  const [profile, setProfile] = useState<UserTripProfile>(
    () => request.tripProfile ?? deriveProfileFromContext(request.tripContext)
  );

  const winner = result.bestOverall;
  const alternatives = result.scoredStays.filter(
    (entry) => entry.stay.id !== winner.stay.id
  );
  const bestConnected = bestAirportStay(result.scoredStays, airports);
  const bestIata = bestConnected
    ? airports[bestConnected.stay.id]?.airport.iata
    : undefined;

  const [visitPlaces, setVisitPlaces] = useState(request.tripContext?.visitPlaces ?? []);
  const tripContext = request.tripContext && { ...request.tripContext, visitPlaces };
  const slots = useMemo(() => request.stays.map<ListingSlot>((stay, index) => {
    const key = "ABCDE"[index] as ListingSlot["key"];
    const { checkIn, checkOut, travelGroup } = request.tripContext ?? {};
    const nights = calculateNights(checkIn, checkOut);
    const estimate = checkIn && checkOut && Number(stay.pricePerNight) > 0 ? {
      checkIn, checkOut, nights, guests: guestsForGroup(travelGroup ?? null),
      amount: "$" + calculateTripCost(stay, nights, profile.travelerCount).total.toFixed(2),
      currency: "USD", startingFrom: false,
    } : null;
    return {
      key, label: `Stay ${key}`, status: "confirmed", name: stay.name,
      url: /^https?:\/\//i.test(stay.url) ? stay.url : "",
      amenities: stay.amenities?.length ? stay.amenities : (stay.facilities ?? []).map(facilityLabel),
      images: stay.images ?? [], highlights: stay.highlights, safety: stay.safety,
      price: stay.bookingPrice ?? estimate, nightly: stay.pricePerNight,
      estimatedPrice: !stay.bookingPrice && !!estimate,
      latitude: locations[stay.id]?.lat, longitude: locations[stay.id]?.lng,
      locationLabel: stay.address || stay.city || stay.placeName,
      bedrooms: stay.bedrooms, beds: stay.beds, bathrooms: stay.bathrooms, maxGuests: stay.maxGuests,
      rating: stay.rating, reviewCount: stay.reviewCount,
      houseRules: stay.houseRulesText?.split(/\n|(?<=\.)\s+/) ?? [],
      bookingRequirements: stay.bookingRequirements ?? [],
    };
  }), [request, locations, profile.travelerCount]);

  // The brief already fetches these places for scoring. Reuse them for the comparison.
  const byLetter = <T,>(values: Record<string, T>) => Object.fromEntries(
    request.stays.flatMap((stay, i) => stay.id in values ? [[slots[i].key, values[stay.id]]] : [])
  );
  const area = {
    airport: { ...airportState, airports: byLetter(airports), errors: byLetter(airportErrors) },
    transit: {
      loading: nearbyLoading, errors: byLetter(nearbyErrors),
      assessments: byLetter(Object.fromEntries(Object.entries(intelligence).map(([id, data]) => [
        id, nearestTransit({latitude: locations[id].lat, longitude: locations[id].lng}, data.places, data.radiusMeters),
      ]))),
      highlights: byLetter(Object.fromEntries(Object.entries(intelligence).map(([id, data]) => [id, neighborhood(data)]))),
    },
  };

  const actions = (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <ShareComparisonButton
          state={{
            travelerType: request.travelerType,
            stays: request.stays,
            weights,
            tripProfile: profile,
            tripContext,
          }}
        />
        {onEdit && <Button variant="outline" onClick={onEdit}>
          <Pencil /> Edit
        </Button>}
        <Button variant="outline" onClick={onStartOver}>
          <ArrowLeft /> Go back
        </Button>
      </div>
  );

  return (
    <div className="flex min-w-0 flex-col gap-7">
      <AmenityResults slots={slots} actions={actions} area={area} visitPlaces={visitPlaces}
        onVisitPlacesChange={setVisitPlaces} onBack={onStartOver} onEdit={onEdit} />
      <details className="border-t-2 border-foreground">
        <summary className="cursor-pointer py-4 text-lg font-bold uppercase tracking-tight">
          Decision analysis &amp; reports
        </summary>
        <div className="flex flex-col gap-7">
          <div className="flex flex-wrap justify-end gap-2">
            <SaveComparisonButton request={{ ...request, tripContext, tripProfile: profile }}
              weights={weights} winnerName={winner.stay.name} />
            <ExportReportButton result={result} weights={weights} profile={profile} />
          </div>
          <BriefingSection
            title="Executive summary"
            meta={<VerdictBadge verdict={winner.verdict} />}
          >
            <div className="flex flex-col gap-6">
              <AiDecisionBrief result={result} weights={weights} profile={profile} />
              <RankingTable scoredStays={result.scoredStays} />
              <details className="border border-border bg-card">
                <summary className="cursor-pointer px-4 py-3 text-sm font-semibold uppercase tracking-wide">
                  Refine trip needs and evidence rules
                </summary>
                <div className="border-t border-border p-4">
                  <UserTripProfileEditor profile={profile} onChange={setProfile} />
                </div>
              </details>
            </div>
          </BriefingSection>

          <BriefingSection title="Itinerary logistics">
            <TravelTimeMatrix
              stays={request.stays}
              locations={locations}
              destinations={visitPlaces}
            />
          </BriefingSection>

          <BriefingSection title="Trip cost">
            <TripCostComparison
              stays={request.stays}
              tripContext={request.tripContext}
              travelers={profile.travelerCount}
            />
          </BriefingSection>

          <BriefingSection title="Evidence match">
            <EvidenceStayMatch scoredStays={result.scoredStays} profile={profile} />
          </BriefingSection>

          <BriefingSection
            title="Airport access"
            meta={bestIata ? `Best: ${bestIata}` : undefined}
          >
            <AirportIntelligence
              scoredStays={result.scoredStays}
              airports={airports}
              errors={airportErrors}
              loading={airportsLoading}
            />
          </BriefingSection>

          <BriefingSection title="Neighborhood analysis">
            <NearbyIntelligence
              scoredStays={result.scoredStays}
              errors={nearbyErrors}
              loading={nearbyLoading}
              radiusMeters={nearbyRadius}
              onRadiusChange={setNearbyRadius}
            />
          </BriefingSection>

          <BriefingSection title="Risk assessment">
            <div className="flex flex-col gap-6">
              <RiskAssessment result={result} weights={weights} />
              <ExplainableScoreBreakdown scoredStays={result.scoredStays} />
            </div>
          </BriefingSection>

          <BriefingSection
            title="Recommended stay"
            meta={<StatusTag status="go">Primary</StatusTag>}
          >
            <div className="flex flex-col gap-4">
              <RecommendationPanel result={result} airports={airports} />
              <div className="grid gap-4 lg:grid-cols-2">
                <ListingScoreCard entry={winner} />
                <ProsConsCard entry={winner} />
              </div>
            </div>
          </BriefingSection>

          <BriefingSection
            title="Alternative options"
            meta={`${String(alternatives.length).padStart(2, "0")} on file`}
          >
            <div className="flex flex-col gap-6">
              {alternatives.map((entry) => (
                <div key={entry.stay.id} className="grid gap-4 lg:grid-cols-2">
                  <ListingScoreCard entry={entry} />
                  <ProsConsCard entry={entry} />
                </div>
              ))}
            </div>
          </BriefingSection>
        </div>
      </details>
    </div>
  );
}

function neighborhood(data: LocationIntelligence): NeighborhoodHighlights {
  const group = (...categories: NearbyCategory[]) => {
    const places = data.places.filter(place => categories.includes(place.category));
    return { count: places.length, names: places.flatMap(place => place.name ? [place.name] : []).slice(0, 3) };
  };
  return {
    radiusMeters: data.radiusMeters,
    food: group("restaurant", "cafe"), grocery: group("grocery"),
    nightlife: group("nightlife"), parksAndSights: group("park", "attraction"),
  };
}
