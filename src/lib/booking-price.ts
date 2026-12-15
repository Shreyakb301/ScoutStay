export interface BookingPrice {
  amount: string;
  nights: number;
  checkIn: string;
  checkOut: string;
  guests: number;
  currency: string;
  startingFrom: boolean;
}

export function stayNights(checkIn: string, checkOut: string): number | null {
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (!validDate(checkIn) || !validDate(checkOut)) return null;
  const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000;
  return Number.isInteger(nights) && nights > 0 ? nights : null;
}

export function withBookingDates(rawUrl: string, options: {checkIn?: string; checkOut?: string; adults?: number; currency?: string}) {
  const url = new URL(rawUrl);
  if (options.checkIn) url.searchParams.set('check_in', options.checkIn);
  if (options.checkOut) url.searchParams.set('check_out', options.checkOut);
  if (options.adults !== undefined) {
    url.searchParams.set('adults', String(options.adults));
    // The intake counts adults. Do not retain hidden guest counts from copied links.
    for (const key of ['children', 'infants', 'pets']) url.searchParams.delete(key);
  }
  if (options.currency) url.searchParams.set('currency', options.currency);
  return url.toString();
}

/** Only accept a dated total from the booking widget, not credit offers or room cards. */
export function extractBookingPrice(data: Record<string, unknown>, url: string): BookingPrice | null {
  const request = new URL(url);
  const checkIn = request.searchParams.get('check_in') ?? '';
  const checkOut = request.searchParams.get('check_out') ?? '';
  const nights = stayNights(checkIn, checkOut);
  if (!nights) return null;
  const actions = data.actions as { javascriptReturns?: { value?: unknown }[] } | undefined;
  for (const entry of actions?.javascriptReturns ?? []) {
    let value = entry.value;
    try { if (typeof value === 'string') value = JSON.parse(value); } catch { continue; }
    const quote = (value as { bookingQuote?: {text?: string; checkIn?: string; checkOut?: string} } | null)?.bookingQuote;
    if (!quote || typeof quote.text !== 'string' || quote.checkIn !== checkIn || quote.checkOut !== checkOut) continue;
    const text = quote.text.replace(/\s+/g, ' ');
    // Airbnb repeats the original crossed-out price in its accessibility label.
    // Remove only that explicitly labelled original, never pick the lowest number.
    const currentPriceText = text.replace(/,?\s*originally\s+(?:US\$|CA\$|AU\$|USD|EUR|GBP|CAD|AUD|INR|\$|€|£|₹)\s*\d[\d,]*(?:\.\d{1,2})?/gi, '');
    const matches = [...currentPriceText.matchAll(/((?:US\$|CA\$|AU\$|USD|EUR|GBP|CAD|AUD|INR|\$|€|£|₹)\s*\d[\d,]*(?:\.\d{1,2})?)\s*(?:for\s+)?(\d+)\s+nights?\b/gi)]
      .filter(match => Number(match[2]) === nights);
    const totals = [...new Set(matches.map(match => match[1].trim()))];
    // More than one total may indicate a crossed-out price or multiple offers.
    if (totals.length !== 1) continue;
    return { amount: totals[0], nights, checkIn, checkOut, guests: Number(request.searchParams.get('adults')) || 1,
      currency: request.searchParams.get('currency') ?? '', startingFrom: /\bfrom\b/i.test(text) };
  }
  return null;
}
