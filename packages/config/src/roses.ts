/**
 * Roses (as on Hinge): a like set apart. It goes first in "Ils vous ont
 * remarqué", shown on its own, and the person sees who sent it even on the
 * free plan. Everyone gets one free rose per calendar month (local time, not
 * carried over); more can be bought and never expire. A rose does not use a
 * daily reaction. The Supabase base applies the same rules (send_rose()).
 *
 * Queue order for the person who receives them: roses, then likes from Plus
 * and Cercle members, then the others; newest first within each group.
 *
 * Payments: simulated in the demo (buy_roses_demo); real purchases will go
 * through Apple, then a server check of the receipt (grant_roses()).
 */
export const ROSES_FREE_PER_MONTH = 1;

/** Packs on sale, price in euros for the whole pack (proposal, to validate). */
export const ROSE_PACKS = [
  { quantity: 1, price: 3.99 },
  { quantity: 3, price: 9.99 },
  { quantity: 12, price: 29.99 },
] as const;
export type RosePack = (typeof ROSE_PACKS)[number]['quantity'];

/** Saving per rose against buying them one by one, in whole percent. */
export const roseSaving = (quantity: RosePack) => {
  const pack = ROSE_PACKS.find((p) => p.quantity === quantity)!;
  return Math.round((1 - pack.price / quantity / ROSE_PACKS[0].price) * 100);
};

/** The database refuses with "no_roses" when the free rose is used and none is left. */
export const isNoRoseError = (e: unknown) => e instanceof Error && /no_roses/.test(e.message);

export interface LikeOrderItem { rose?: boolean; fromPaid?: boolean; createdAt: string }
/** "Ils vous ont remarqué" order: roses, then paid members, then the rest; newest first in each. */
export const likesOrder = <T extends LikeOrderItem>(items: T[]): T[] =>
  [...items].sort((a, b) => Number(!!b.rose) - Number(!!a.rose) || Number(!!b.fromPaid) - Number(!!a.fromPaid) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
