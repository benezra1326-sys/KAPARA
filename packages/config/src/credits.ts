/**
 * Credits: what a free member spends to write directly to someone they have
 * no match with (Avishay, 01/12). Plus and Cercle include direct messages.
 * Writing to one's matches, and answering someone who wrote first, are always
 * free. Same packs as credit_pack_ok() in the Supabase base. Payments: simulated
 * (demo and test builds) until an Apple purchase is checked by the server.
 */
import { LIMITS, type PlanId } from './plans';

export interface CreditPack { credits: number; price: number }

/** Packs sold, prices in euros (to confirm with Avishay before launch). */
export const CREDIT_PACKS: CreditPack[] = [
  { credits: 5, price: 3.99 },
  { credits: 15, price: 9.99 },
  { credits: 40, price: 19.99 },
];

/** One direct message (the first one, to someone without a match) costs this many credits on the free plan. */
export const DIRECT_MESSAGE_COST = 1;

/** Direct messages without a match are part of the plan (no credit spent). */
export const directIncluded = (plan: PlanId, isAdmin = false) => isAdmin || LIMITS[plan].directMessages;

/** Saving of a pack against the smallest one, in whole percent. */
export function creditSaving(pack: CreditPack): number {
  const base = CREDIT_PACKS[0]!;
  return Math.max(0, Math.round((1 - pack.price / pack.credits / (base.price / base.credits)) * 100));
}

/** The database refuses with "credits_required" when the balance is empty. */
export const isNoCreditError = (e: unknown) => e instanceof Error && /credits_required/.test(e.message);
