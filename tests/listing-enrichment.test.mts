import assert from 'node:assert/strict';
import test from 'node:test';
import { extractPublicLocation, validCoordinates } from '../src/lib/listing-location.ts';
import { validateHighlights, listingEvidence } from '../src/lib/listing-highlights.ts';
import { extractListingHighlights } from '../src/lib/extract-listing-highlights.ts';
const script = (data: unknown, ld = false) => `<script type="application/${ld ? 'ld+' : ''}json">${JSON.stringify(data)}</script>`;

test('reads Hotel coordinates and prefers the public map pin over rounded metadata', () => {
  const ld = script({ '@type': 'Hotel', latitude: 48.8731, longitude: 2.3097, address: { addressLocality: 'Paris' } }, true);
  assert.equal(extractPublicLocation(ld)?.source, 'airbnb-structured');
  const map = script({ data: { node: { pdpPresentation: { location: { __typename: 'StaysPdpLocation', latitude: 48.8731071, longitude: 2.309668, locationName: '8th Arrondissement, Paris' } } } } });
  assert.deepEqual(extractPublicLocation(ld + map), { latitude: 48.8731071, longitude: 2.309668, label: '8th Arrondissement, Paris', source: 'airbnb-map' });
});

test('supports JSON-LD graphs and nested geo but rejects POIs and invalid coordinates', () => {
  assert.equal(extractPublicLocation(script({ '@graph': [{ '@type': 'VacationRental', geo: { latitude: 40, longitude: -73 } }] }, true))?.latitude, 40);
  assert.equal(extractPublicLocation(script({ nearby: { latitude: 48, longitude: 2 } })), null);
  assert.equal(extractPublicLocation(script({ '@type': 'Hotel', latitude: 900, longitude: 2 }, true)), null);
  assert.equal(validCoordinates(null, null), false);
  assert.equal(validCoordinates(NaN, Infinity), false);
  assert.equal(extractPublicLocation(script([{ '@type': 'Hotel', latitude: 40, longitude: 2 }, { '@type': 'Hotel', latitude: 30, longitude: 2 }], true)), null);
});

test('keeps sourced highlights and conditions, rejecting invented claims', () => {
  const source = listingEvidence('### Self-serve bar\n\nPour yourself a drink from 2 p.m. to 2 a.m.\n\n### Flexible breakfast options\nAvailable for a fee.\n\n### Free cancellation before December 17\n\nGalleries and haute couture houses.');
  const data = validateHighlights({ property: ['Self-serve bar\nPour yourself a drink from 2 p.m. to 2 a.m.', 'Available for a fee.', 'Free breakfast'], booking: ['Free cancellation before December 17'], neighborhood: ['Galleries and haute couture houses.'], houseRules: [] }, source);
  assert.equal(data.property.length, 2);
  assert.deepEqual(data.booking, ['Free cancellation before December 17']);
  assert.equal(data.neighborhood.length, 1);
});

test('AI failures preserve a nonfatal warning and empty highlights', async () => {
  const original = globalThis.fetch;
  const key = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-placeholder';
  globalThis.fetch = async () => new Response('{}', { status: 429 });
  try {
    const result = await extractListingHighlights('Self-serve bar');
    assert.ok(result.warning);
    assert.deepEqual(result.highlights.property, []);
  } finally {
    globalThis.fetch = original;
    if (key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = key;
  }
});

test('listing-card backup preserves neighborhood, service hours, fees and cancellation deadline', async () => {
  const { extractHighlightCards } = await import('../src/lib/listing-highlights.ts');
  const html = script({ '@type': 'Hotel', amenityFeature: [
    { name: 'Located on Rue du Faubourg Saint-Honoré.', value: 'Boutiques, galleries, and haute couture houses.' },
    { name: 'Flexible breakfast options', value: 'Available for a fee.' },
    { name: 'Self-serve bar', value: 'From 2 p.m. to 2 a.m.' },
  ] }, true);
  const cards = extractHighlightCards(html, '## Listing highlights\n\n### Free cancellation before December 17\n\nGet a full refund if you change your mind.\n\n## Choose your room');
  assert.match(cards.neighborhood[0], /galleries/);
  assert.match(cards.property[0], /for a fee/);
  assert.match(cards.property[1], /2 p.m. to 2 a.m./);
  assert.match(cards.booking[0], /December 17.*full refund/);
});

test('navigation Reviews text does not truncate listing highlights', () => {
  const text = listingEvidence('# Hotel\n\nPhotos\n\nReviews\n\nLocation\n\n## Listing highlights\n\n### Free cancellation before December 17\n\n## Reviews\nUnrelated guest prose');
  assert.match(text, /Free cancellation before December 17/);
  assert.doesNotMatch(text, /Unrelated guest prose/);
});

test('walkable landmark cards belong to neighborhood highlights', async () => {
  const { extractHighlightCards } = await import('../src/lib/listing-highlights.ts');
  const cards = extractHighlightCards(script({ '@type': 'Hotel', amenityFeature: [{ name: 'Walkable to major landmarks', value: 'Stroll 10 minutes to the Seine.' }] }, true), '');
  assert.equal(cards.neighborhood.length, 1);
  assert.equal(cards.property.length, 0);
});

test('completed AI responses are validated; refusals and truncation stay nonfatal', async () => {
  const original = globalThis.fetch;
  const key = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-placeholder';
  try {
    globalThis.fetch = async () => Response.json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify({ neighborhood: ['Galleries nearby.'], property: ['Invented pool'], booking: [], houseRules: [] }) }] }] });
    const result = await extractListingHighlights('Galleries nearby.');
    assert.deepEqual(result.highlights.neighborhood, ['Galleries nearby.']);
    assert.deepEqual(result.highlights.property, []);
    assert.equal(result.warning, null);
    for (const body of [
      { status: 'incomplete', output: [] },
      { status: 'completed', output: [{ content: [{ type: 'refusal', refusal: 'Refused' }] }] },
    ]) {
      globalThis.fetch = async () => Response.json(body);
      assert.ok((await extractListingHighlights('Galleries nearby.')).warning);
    }
  } finally {
    globalThis.fetch = original;
    if (key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = key;
  }
});
