/**
 * ZIV's offer: free, Plus, Cercle, in one place. The ZIV API applies these
 * limits on the server (likes per day, daily selection size); the Supabase
 * test base mirrors them in its `plans` table. Payments: none is real until
 * an Apple or Google purchase is validated by the server, so the production
 * app (API) shows paid plans as "coming soon" and everyone is on `free`.
 * The demo and test builds keep a simulated purchase, announced as such.
 *
 * Rule from the benchmark: safety (block, report), values-based criteria and
 * messages with one's matches are never paid. One's own city is free;
 * looking at another city in "Pour toi" is Plus and Cercle (Avishay, 23/11).
 */
export type PlanId = 'free' | 'plus' | 'cercle';
export type Months = 1 | 3 | 6;
export type QuotaKind = 'like' | 'liveCall';

export interface PlanLimits {
  /** Reactions sent per day; null = unlimited. */
  likesPerDay: number | null;
  /** Profiles in the daily "Pour toi" selection. */
  picksPerDay: number;
  /** Live calls started per day (receiving a call is always free); null = unlimited. */
  liveCallsPerDay: number | null;
  /** See who noticed you. */
  seeLikes: boolean;
  /** Go back to a profile you passed. */
  rewind: boolean;
  /** Discreet mode: only people you noticed can see you. */
  discreet: boolean;
  /** Choose gender and city, everywhere (Live, Pour toi, Mes préférences). Free sees everyone (Avishay, 2/12). */
  liveFilters: boolean;
  /** "Pour toi" in another city than one's own (travel, a move to come). */
  otherCity: boolean;
  /**
   * Croisés: how many of the most recent people crossed are shown; the
   * others stay blurred, behind the next plan. null = everyone (Avishay, 1/12).
   */
  crossedVisible: number | null;
  /** Write to someone without a match. Free plan: one credit per direct message (see credits.ts). */
  directMessages: boolean;
}

/**
 * Free is generous on purpose (Avishay, 04/12: "well over 20 actions"): 30
 * reactions a day (Hinge gives about 8, Bumble about 25), 12 profiles, the 5
 * latest Croisés. Same values as the `plans` table in the Supabase base.
 */
export const LIMITS: Record<PlanId, PlanLimits> = {
  free: { likesPerDay: 30, picksPerDay: 12, liveCallsPerDay: null, seeLikes: false, rewind: false, discreet: false, liveFilters: false, otherCity: false, crossedVisible: 5, directMessages: false },
  plus: { likesPerDay: 100, picksPerDay: 25, liveCallsPerDay: null, seeLikes: true, rewind: true, discreet: false, liveFilters: true, otherCity: true, crossedVisible: 10, directMessages: true },
  cercle: { likesPerDay: null, picksPerDay: 40, liveCallsPerDay: null, seeLikes: true, rewind: true, discreet: true, liveFilters: true, otherCity: true, crossedVisible: null, directMessages: true },
};

/**
 * Monthly price in euros for each commitment (total = monthly × months).
 * Grid set by Avishay on 04/12: Plus 9,99 the week and about 24 the month,
 * Cercle in the forties; 3 and 6 months bring the monthly price down.
 */
export const PRICES: Record<Exclude<PlanId, 'free'>, Record<Months, number>> = {
  plus: { 1: 23.99, 3: 17.99, 6: 13.99 },
  cercle: { 1: 44.99, 3: 32.99, 6: 24.99 },
};

export const PLAN_ORDER: PlanId[] = ['free', 'plus', 'cercle'];
export const rank = (p: PlanId) => PLAN_ORDER.indexOf(p);

/**
 * Subscription lengths, as on Hinge (Avishay, 02/12): one week, one, three or
 * six months. The longer, the cheaper per month. The week is a trial: dearer
 * per day, nothing to commit. Roses stay sold on their own (roses.ts).
 * Same list as subscribe_demo_term() in the Supabase base.
 */
export type Term = '1w' | '1m' | '3m' | '6m';
export const TERMS: Term[] = ['1w', '1m', '3m', '6m'];
/** Months covered by each length (the week is 0: it is counted in days). */
export const TERM_MONTHS: Record<Term, 0 | Months> = { '1w': 0, '1m': 1, '3m': 3, '6m': 6 };

/** Price of one week, in euros (Avishay, 04/12: Plus 9,99 the week). */
export const WEEK_PRICES: Record<Exclude<PlanId, 'free'>, number> = { plus: 9.99, cercle: 17.99 };

/** Total charged for a length, in euros. */
export const termPrice = (plan: Exclude<PlanId, 'free'>, term: Term) => {
  const m = TERM_MONTHS[term];
  return m === 0 ? WEEK_PRICES[plan] : total(plan, m);
};

/** What it comes to per month (one week shows its own weekly price instead). */
export const termMonthly = (plan: Exclude<PlanId, 'free'>, term: Term) => {
  const m = TERM_MONTHS[term];
  return m === 0 ? null : PRICES[plan][m];
};

/** Saving against paying month by month, in whole percent (0 for one week or one month). */
export const termSaving = (plan: Exclude<PlanId, 'free'>, term: Term) => {
  const m = TERM_MONTHS[term];
  return m === 0 ? 0 : saving(plan, m);
};

/**
 * Earned, not bought (Avishay, 3/12): one week of Plus when one's profile is
 * verified, and one more for each invited friend who gets verified. Neutral
 * for everyone: no rule ever depends on gender. A member already subscribed
 * gets the week added to their plan. Applied by the database (plan_gifts).
 */
export const GIFT_DAYS = 7;

/**
 * Founder price: the first subscribers keep today's prices for life; prices
 * may rise later for new members only. Seats are counted by the database
 * (app_settings founder_seats, founder_prices). FOUNDER_GRID names the grid kept.
 */
export const FOUNDER_SEATS = 1000;
export const FOUNDER_GRID = 'launch-2026';

/**
 * Founder price (Avishay, 04/12): the first FOUNDER_SEATS subscribers pay
 * half price, for life. Rounded down to the cent (23,99 → 11,99).
 */
export const FOUNDER_DISCOUNT = 50;
export const founderPrice = (price: number) => Math.floor((Math.round(price * 100) * (100 - FOUNDER_DISCOUNT)) / 100) / 100;

/** Total charged for a commitment, rounded to the cent. */
export const total = (plan: Exclude<PlanId, 'free'>, months: Months) => Math.round(PRICES[plan][months] * months * 100) / 100;

/** Saving against paying month by month, in whole percent. */
export const saving = (plan: Exclude<PlanId, 'free'>, months: Months) => Math.round((1 - PRICES[plan][months] / PRICES[plan][1]) * 100);

/** What is left today; null = unlimited. */
export function remaining(limits: PlanLimits, used: Record<QuotaKind, number>, kind: QuotaKind): number | null {
  const max = kind === 'like' ? limits.likesPerDay : limits.liveCallsPerDay;
  return max == null ? null : Math.max(0, max - (used[kind] ?? 0));
}

/** The cheapest plan that lifts a given limit or unlocks a feature. */
export function planFor(need: QuotaKind | 'seeLikes' | 'rewind' | 'discreet' | 'picks' | 'liveFilters' | 'otherCity' | 'crossed' | 'directMessages', from: PlanId): PlanId {
  for (const p of PLAN_ORDER.slice(rank(from) + 1)) {
    const l = LIMITS[p], f = LIMITS[from];
    const better =
      need === 'like' ? l.likesPerDay == null || (f.likesPerDay != null && l.likesPerDay > f.likesPerDay)
      : need === 'liveCall' ? l.liveCallsPerDay == null || (f.liveCallsPerDay != null && l.liveCallsPerDay > f.liveCallsPerDay)
      : need === 'picks' ? l.picksPerDay > f.picksPerDay
      : need === 'crossed' ? l.crossedVisible == null || (f.crossedVisible != null && l.crossedVisible > f.crossedVisible)
      : l[need];
    if (better) return p;
  }
  return 'cercle';
}

/**
 * Live: choosing gender and city. Paid plans and the administrator, for
 * everyone alike (Avishay, 23/11). Same rule as can_filter_live() in the database.
 */
export const canFilterLive = (plan: PlanId, isAdmin = false) => isAdmin || LIMITS[plan].liveFilters;

/** The database refuses with "quota_exceeded" once a daily limit is reached. */
export const isQuotaError = (e: unknown) => e instanceof Error && /quota_exceeded/.test(e.message);

/** May look at another city in "Pour toi". The database's limits don't carry it yet: decided by the plan. */
export const canBrowseOtherCity = (plan: PlanId, isAdmin = false) => isAdmin || LIMITS[plan].otherCity;

/** Croisés: how many of the latest people crossed this member sees in full (null = everyone). */
export const crossedVisible = (plan: PlanId, isAdmin = false): number | null => (isAdmin ? null : LIMITS[plan].crossedVisible);

/**
 * Croisés beyond the plan: the list keeps its order (most recent first) and
 * its length, but anyone past the limit is locked. `strip` blanks who they
 * are (the API never sends a locked name or photo); without it, the demo
 * keeps the photo so the screen can blur it.
 */
export function lockCrossed<T extends { userId: string; firstName: string; age: number; photoUrl: string | null }>(
  items: T[], visible: number | null, strip = true,
): (T & { locked?: boolean })[] {
  if (visible == null) return items;
  return items.map((it, i) => (i < visible ? it
    : strip ? { ...it, userId: `locked-${i}`, firstName: '', age: 0, photoUrl: null, locked: true }
    : { ...it, locked: true }));
}
