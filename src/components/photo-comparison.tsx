"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight, Images, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Gallery = { label?: string; key: "A" | "B" | "C" | "D" | "E"; name: string; images: string[] };

function PhotoRow({ listing }: { listing: Gallery }) {
  const strip = useRef<HTMLDivElement>(null);
  const [first, setFirst] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const photos = listing.images.filter(src => !failed.includes(src));
  const label = listing.label ?? `Airbnb ${listing.key}`;
  const lastStart = Math.max(0, photos.length - 3);
  const start = Math.min(first, lastStart);

  function move(direction: number) {
    const row = strip.current;
    if (!row) return;
    const step = row.children[1].getBoundingClientRect().left - row.children[0].getBoundingClientRect().left;
    row.scrollBy({ left: step * direction });
  }

  return (
    <section aria-label={label}>
      <div className="mb-3 flex items-center gap-2 sm:gap-3">
        <span className={cn("data flex size-8 shrink-0 items-center justify-center font-bold",
          listing.key === "A" ? "bg-signal text-signal-foreground" : "bg-primary text-primary-foreground"
        )}>{listing.key}</span>
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base" title={listing.name}>
          {listing.name}
        </h3>
        {lastStart > 0 && (
          <>
            <span aria-live="polite" className="data shrink-0 text-xs text-muted-foreground">
              {start + 1}–{start + 3} / {photos.length}
            </span>
            <Button size="icon" variant="outline" aria-label={`Previous pictures for ${label}`}
              disabled={start === 0} onClick={() => move(-1)}>
              <ChevronLeft />
            </Button>
            <Button size="icon" variant="outline" aria-label={`Next pictures for ${label}`}
              disabled={start === lastStart} onClick={() => move(1)}>
              <ChevronRight />
            </Button>
          </>
        )}
      </div>
      {photos.length ? (
        <div ref={strip} role="group" aria-label={`Photos for ${label}`} tabIndex={lastStart ? 0 : -1}
          className="grid snap-x snap-mandatory auto-cols-[calc((100%_-_1rem)/3)] grid-flow-col gap-2 overflow-x-auto overscroll-x-contain motion-safe:scroll-smooth [scrollbar-width:none]"
          onScroll={({ currentTarget: row }) => {
            const range = row.scrollWidth - row.clientWidth;
            setFirst(range > 0 ? Math.round(row.scrollLeft / range * lastStart) : 0);
          }}>
          {photos.map((src, index) => (
            <div key={src} className="relative aspect-[4/3] max-h-[30dvh] w-full snap-start bg-muted">
              <Image src={src} alt={`${listing.name} photo ${index + 1}`} fill unoptimized
                className="object-cover" onError={() => setFailed(prev => [...prev, src])} />
            </div>
          ))}
        </div>
      ) : <p className="text-sm text-muted-foreground">No photos available for {label}.</p>}
    </section>
  );
}

export function PhotoComparison({ listings }: { listings: Gallery[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" aria-haspopup="dialog" onClick={() => {
        setOpen(true);
        dialog.current?.showModal();
      }}>
        <Images /> Compare pictures
      </Button>
      <dialog ref={dialog} aria-labelledby="picture-comparison-title" onClose={() => setOpen(false)}
        onClick={event => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
        className="m-auto max-h-[94dvh] w-[96vw] max-w-6xl overscroll-contain bg-card p-0 text-foreground shadow-xl backdrop:bg-black/65">
        <div className="space-y-5 p-3 sm:p-6">
          <div className="flex items-center justify-between border-b-2 border-foreground pb-3">
            <h2 id="picture-comparison-title" className="text-lg font-bold uppercase tracking-tight sm:text-2xl">
              Compare pictures
            </h2>
            <Button variant="ghost" size="icon" aria-label="Close picture comparison" onClick={() => dialog.current?.close()}>
              <X />
            </Button>
          </div>
          {open && listings.map(listing => <PhotoRow key={listing.key} listing={listing} />)}
        </div>
      </dialog>
    </>
  );
}
