import { REGIONS, type Region } from '@kapara/config';

/**
 * Finding a city, as on Hinge and Tinder Passport (Avishay, 04/12): type a
 * few letters, or "near me". Pure helpers, no UI: the sheet is in
 * src/ui/CityPicker.tsx. No city is hard-coded here either: REGIONS decides.
 */

/** Lower case, no accents, no dashes: "Genève" and "geneve", "Tel-Aviv" and "tel aviv" match. */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[-'’.]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Cities matching a query, on the city name (shown and original) and the
 * country name. Cities whose name starts with the query come first.
 */
export function searchCities(query: string, label: (r: Region) => { city: string; country: string }, regions: readonly Region[] = REGIONS): Region[] {
  const q = fold(query);
  if (!q) return [...regions];
  const scored = regions.map((r) => {
    const { city, country } = label(r);
    const names = [fold(city), fold(r.city)];
    const score = names.some((n) => n.startsWith(q)) ? 0
      : names.some((n) => n.split(' ').some((w) => w.startsWith(q))) ? 1
      : names.some((n) => n.includes(q)) ? 2
      : fold(country).startsWith(q) || r.country.toLowerCase() === q ? 3
      : -1;
    return { r, score };
  });
  return scored.filter((x) => x.score >= 0).sort((a, b) => a.score - b.score).map((x) => x.r);
}

/** Distance in kilometres between two points (haversine). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The ZIV city closest to a position, with its distance in km. */
export function nearestCity(pos: { lat: number; lng: number }, regions: readonly Region[] = REGIONS): { region: Region; km: number } {
  let best = { region: regions[0]!, km: Infinity };
  for (const r of regions) {
    const km = distanceKm(pos, r.center);
    if (km < best.km) best = { region: r, km };
  }
  return best;
}

/** Flag emoji from an ISO 3166-1 alpha-2 code ("FR" → 🇫🇷). */
export const flagOf = (country: string) =>
  /^[A-Z]{2}$/.test(country) ? String.fromCodePoint(...[...country].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : '';

/** Most recent first, no duplicates, at most `max`. */
export const pushRecent = (list: readonly string[], code: string, max = 4) => [code, ...list.filter((c) => c !== code)].slice(0, max);

/**
 * Cities grouped by country for the list: the member's own country first,
 * then the others in alphabetical order; cities sorted inside each group.
 */
export function groupByCountry(regions: readonly Region[], label: (r: Region) => { city: string; country: string }, homeCountry: string | undefined, lang: string) {
  const groups = new Map<string, Region[]>();
  for (const r of regions) groups.set(r.country, [...(groups.get(r.country) ?? []), r]);
  return [...groups.entries()]
    .map(([country, list]) => ({
      country,
      name: label(list[0]!).country,
      cities: [...list].sort((a, b) => label(a).city.localeCompare(label(b).city, lang)),
    }))
    .sort((a, b) => Number(b.country === homeCountry) - Number(a.country === homeCountry) || a.name.localeCompare(b.name, lang));
}
