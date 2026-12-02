import type { Gender } from '@kapara/shared';

/**
 * "Je recherche": who a member wants to meet. Same rule as the database
 * (public.seeks_match): both sides must want each other. A man seeking
 * women sees women who seek men; a man seeking men sees men who seek men.
 * Without an answer yet, a default from the member's own gender.
 */
export const ALL_GENDERS: Gender[] = ['woman', 'man', 'nonbinary'];

export const defaultSeeks = (gender?: Gender): Gender[] =>
  gender === 'man' ? ['woman'] : gender === 'woman' ? ['man'] : [...ALL_GENDERS];

export const effectiveSeeks = (gender?: Gender, seeks?: readonly Gender[] | null): Gender[] =>
  seeks?.length ? [...seeks] : defaultSeeks(gender);

type Side = { gender?: Gender | null; seeks?: readonly Gender[] | null };

/**
 * Both ways: I seek their gender, they seek mine. Someone without a gender never shows.
 * `choose: false` (free plan, Avishay 2/12): choosing the gender is paid, so my
 * side is open to everyone; the other person's own choice still applies.
 * Same rule as public.viewer_seeks_match in the database.
 */
export function seeksMatch(me: Side, other: Side, { choose = true }: { choose?: boolean } = {}): boolean {
  if (!other.gender) return false;
  if (choose && !effectiveSeeks(me.gender ?? undefined, me.seeks).includes(other.gender)) return false;
  if (!me.gender) return true;
  return effectiveSeeks(other.gender, other.seeks).includes(me.gender);
}
