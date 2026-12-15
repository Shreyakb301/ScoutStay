"use client";

import { useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Panel } from "@/components/briefing";
import { stayNights } from "@/lib/booking-price";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isValidAirbnbUrl } from "@/lib/listing-normalizer";
import type { NormalizedListing } from "@/lib/scrape-types";
import type { TripContext } from "@/lib/trip-intake";

export type ImportJob = {
  url: string;
  listing?: NormalizedListing;
  error?: string;
};

function listingKey(url: string) {
  return url.match(/\/rooms\/(\d+)/)?.[1] ?? url.trim();
}

export function ScrapeListingPanel({ urls, disabled, onImport, dates, onDates, locked }: {
  dates: Pick<TripContext, "checkIn" | "checkOut">;
  onDates: (patch: Partial<Pick<TripContext, "checkIn" | "checkOut">>) => void;
  locked: boolean;
  urls: string[];
  disabled: boolean;
  onImport: (url: string) => void;
}) {
  const [url, setUrl] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const valid = isValidAirbnbUrl(url);
  const invalidDates = !stayNights(dates.checkIn ?? "", dates.checkOut ?? "");
  const duplicate = valid && urls.some(value => listingKey(value) === listingKey(url));
  const submit = () => {
    if (disabled || !valid || duplicate || invalidDates) return;
    onImport(url.trim());
    setUrl("");
    input.current?.focus();
  };

  return (
    <Panel bodyClassName="flex flex-col gap-2 p-5">
      <div className="mb-2 grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="trip-check-in">Check-in</Label>
          <Input type="date" id="trip-check-in" disabled={locked} value={dates.checkIn ?? ""}
            onChange={event => onDates({ checkIn: event.target.value || null })} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="trip-check-out">Checkout</Label>
          <Input type="date" id="trip-check-out" disabled={locked} min={dates.checkIn ?? undefined}
            value={dates.checkOut ?? ""} onChange={event => onDates({ checkOut: event.target.value || null })} />
        </div>
      </div>
      {invalidDates && (url || dates.checkIn || dates.checkOut) && <p role="alert" className="text-sm text-destructive">Choose both dates with checkout after check-in.</p>}
      <Label htmlFor="scrape-url">Airbnb listing link</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Input
            ref={input}
            id="scrape-url"
            inputMode="url"
            placeholder="https://www.airbnb.com/rooms/12345678"
            value={url}
            onChange={event => {
              const value = event.target.value;
              setUrl(value);
              if (locked || dates.checkIn || dates.checkOut || !isValidAirbnbUrl(value)) return;
              const params = new URL(value).searchParams;
              const checkIn = params.get("check_in") ?? "";
              const checkOut = params.get("check_out") ?? "";
              if (stayNights(checkIn, checkOut)) onDates({ checkIn, checkOut });
            }}
            onKeyDown={event => {
              if (event.key === "Enter") {
                event.preventDefault();
                submit();
              }
            }}
            aria-invalid={!!url && (!valid || duplicate)}
            className="pr-9"
            disabled={disabled}
          />
          {valid && !duplicate && <Check className="absolute inset-y-0 right-2 my-auto size-4 text-go" />}
        </div>
        <Button type="button" size="lg" onClick={submit} disabled={!valid || duplicate || disabled || invalidDates}>
          Import listing
        </Button>
      </div>
      {url && (!valid || duplicate) && (
        <p role="alert" className="text-sm text-destructive">
          {duplicate ? "This listing is already included." : "Enter an Airbnb listing link."}
        </p>
      )}
    </Panel>
  );
}

export function ImportCard({ job, label, onRetry, onCancel, onManual }: {
  job: ImportJob;
  label: string;
  onRetry: () => void;
  onCancel: () => void;
  onManual: () => void;
}) {
  return (
    <Panel title={label} className="min-w-0" bodyClassName="space-y-3">
      <p className="truncate text-sm text-muted-foreground" title={job.url}>{job.url.split("?")[0]}</p>
      {job.error ? (
        <p role="alert" className="text-sm text-destructive">{job.error}</p>
      ) : (
        <p role="status" className="flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin text-signal" /> Importing listing…
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {job.error && <>
          <Button type="button" onClick={onRetry}>Retry</Button>
          <Button type="button" variant="outline" onClick={onManual}>Enter manually</Button>
        </>}
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </Panel>
  );
}
