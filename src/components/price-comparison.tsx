import type { BookingPrice } from "@/lib/booking-price";

export function PriceComparison({ listings }: {
  listings: { key: string; name: string; url: string; nightly?: string; estimated?: boolean; price?: BookingPrice | null }[];
}) {
  if (listings.every((item) => !item.price && !item.nightly)) return null;

  return (
    <section aria-labelledby="price-heading" className="mt-3">
      <div className="border-b-2 border-foreground pb-2">
        <h2 id="price-heading" className="text-2xl font-bold uppercase tracking-tight">{listings.some(item => item.nightly && !item.price) ? "Stay prices" : "Total stay price"}</h2>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {listings.map(({key, name, url, price, nightly, estimated}) => (
          <article key={key} className="min-w-0 border border-border bg-card p-4">
            <h3 className="line-clamp-2 wrap-anywhere font-semibold" title={name}>{name}</h3>
            <p className="mt-4 text-3xl font-bold">{price ? `${estimated ? "Est. " : price.startingFrom ? "From " : ""}${price.amount}` : nightly ? `$${nightly}` : "Price unavailable"}</p>
            {price ? <>
              <p className="mt-2 text-sm">{price.nights} {price.nights === 1 ? "night" : "nights"} · {price.guests} {price.guests === 1 ? "adult" : "adults"} · {price.currency}</p>
              <p className="mt-1 text-xs text-muted-foreground">{price.checkIn} → {price.checkOut}</p>
            </> : <p className="mt-2 text-xs text-muted-foreground">{nightly ? "Per night · USD" : "Not listed for these dates."}</p>}
            {url && <a href={url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm underline">{nightly !== undefined ? "View listing" : "Check price on Airbnb"}</a>}
          </article>
        ))}
      </div>
    </section>
  );
}
