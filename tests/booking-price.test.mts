import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { extractBookingPrice, stayNights, withBookingDates } from '../src/lib/booking-price.ts';
import { EXTRACT_AIRBNB_PRICE_SCRIPT } from '../src/lib/airbnb-browser-scripts.ts';
const url = 'https://www.airbnb.com/rooms/1265043203153512260?check_in=2026-12-18&check_out=2026-12-20&adults=1&currency=USD';
const data = (text: string, checkIn = '2026-12-18', checkOut = '2026-12-20') => ({ actions: { javascriptReturns: [{ value: { bookingQuote: {text, checkIn, checkOut} } }] } });

test('extracts the real booking widget total, preserving From rather than multiplying it', () => {
  assert.deepEqual(extractBookingPrice(data('From $362 $362 for 2 nights for 2 nights Check-in 12/18/2026 Checkout 12/20/2026 Guests 1 guest'), url), {
    amount: '$362', nights: 2, checkIn: '2026-12-18', checkOut: '2026-12-20', guests: 1, currency: 'USD', startingFrom: true,
  });
  assert.equal(extractBookingPrice(data('US$1,234.56 for 2 nights'), url)?.amount, 'US$1,234.56');
});

test('rejects stale dates, credit offers, nightly rates and ambiguous totals', () => {
  for (const text of ['$51 Airbnb credit', '$181 per night', '$362 for 3 nights', '$400 for 2 nights $362 for 2 nights', 'Select dates']) assert.equal(extractBookingPrice(data(text), url), null);
  assert.equal(extractBookingPrice(data('$362 for 2 nights', '2026-11-18', '2026-11-20'), url), null);
  assert.equal(extractBookingPrice({}, url), null);
});

test('selected dates and guests override link parameters for consistent quotes', () => {
  const result = new URL(withBookingDates(url + '&children=3&pets=1', {checkIn:'2026-12-21',checkOut:'2026-12-24',adults:2,currency:'EUR'}));
  assert.equal(result.searchParams.get('check_in'),'2026-12-21');
  assert.equal(result.searchParams.get('check_out'),'2026-12-24');
  assert.equal(result.searchParams.get('adults'),'2');
  assert.equal(result.searchParams.get('currency'),'EUR');
  assert.equal(result.searchParams.has('children'),false);
  assert.equal(result.searchParams.has('pets'),false);
});

test('validates calendar dates and overnight duration', () => {
  assert.equal(stayNights('2026-12-18','2026-12-20'),2);
  assert.equal(stayNights('2026-12-18','2026-12-18'),null);
  assert.equal(stayNights('2026-02-30','2026-03-03'),null);
  assert.equal(stayNights('', ''),null);
});

test('browser extraction uses the booking widget and its displayed dates', () => {
  const result = vm.runInNewContext(EXTRACT_AIRBNB_PRICE_SCRIPT, { document: {
    querySelector: (selector: string) => selector === '[data-testid="book-it-default"]' ? {
      innerText: 'From $362 for 2 nights',
      querySelectorAll: () => [{ getAttribute: () => 'Change dates; Check-in: 2026-12-18; Checkout: 2026-12-20' }],
    } : null,
  } });
  assert.equal(result.bookingQuote.checkIn,'2026-12-18');
  assert.equal(result.bookingQuote.checkOut,'2026-12-20');
  assert.equal(result.bookingQuote.text,'From $362 for 2 nights');
});

test('uses the discounted hotel total and excludes the explicitly original price', () => {
  const result = extractBookingPrice(data('From\n$497\n$449\n$449 for 2 nights, originally $497\nfor 2 nights\nCHECK-IN\n12/18/2026\nCHECKOUT\n12/20/2026'), url);
  assert.equal(result?.amount, '$449');
  assert.equal(result?.startingFrom, true);
});
