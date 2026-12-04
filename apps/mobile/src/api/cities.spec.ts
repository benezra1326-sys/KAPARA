import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REGIONS } from '@kapara/config';
import { flagOf, fold, groupByCountry, nearestCity, pushRecent, searchCities } from '../me/cities';

const label = (r: (typeof REGIONS)[number]) => ({ city: r.city, country: r.country === 'FR' ? 'France' : r.country === 'IL' ? 'Israël' : r.country });

test('search ignores accents, case and dashes, and puts name matches first', () => {
  assert.equal(fold('Genève'), 'geneve');
  assert.equal(searchCities('geneve', label)[0]?.code, 'ch-geneve');
  assert.equal(searchCities('tel aviv', label)[0]?.code, 'il-tel-aviv');
  assert.equal(searchCities('mar', label).slice(0, 2).map((r) => r.code).sort().join(), 'es-marbella,fr-marseille');
  assert.ok(searchCities('israël', label).every((r) => r.country === 'IL'));
  assert.equal(searchCities('zzzz', label).length, 0);
  assert.equal(searchCities('  ', label).length, REGIONS.length);
});

test('near me picks the closest ZIV city', () => {
  assert.equal(nearestCity({ lat: 48.86, lng: 2.29 }).region.code, 'fr-paris');
  assert.equal(nearestCity({ lat: 36.48, lng: -4.95 }).region.code, 'es-marbella');
  assert.ok(nearestCity({ lat: 48.86, lng: 2.29 }).km < 10);
});

test('recent cities: most recent first, no duplicates, four at most', () => {
  assert.deepEqual(pushRecent(['a', 'b', 'c', 'd'], 'c'), ['c', 'a', 'b', 'd']);
  assert.deepEqual(pushRecent(['a', 'b', 'c', 'd'], 'e'), ['e', 'a', 'b', 'c']);
});

test('countries: own country first, flags from ISO codes', () => {
  const groups = groupByCountry(REGIONS, label, 'IL', 'fr');
  assert.equal(groups[0]?.country, 'IL');
  assert.equal(groups.reduce((n, g) => n + g.cities.length, 0), REGIONS.length);
  assert.equal(flagOf('FR'), '🇫🇷');
  assert.equal(flagOf('x'), '');
});
