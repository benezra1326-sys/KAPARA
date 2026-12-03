import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { ProfilePublic } from '@kapara/shared';
import { useRole } from '../account';
import { kv } from '../account/kv';
import { CLOUD, must, sb } from '../cloud/client';
import { DEMO_MODE } from '../api/client';
import { DEMO_PICKS } from '../demo/profiles';
import i18n from '../i18n';
import { meStore } from '../me/store';
import { likesOrder } from '@kapara/config';
import { setChoosesFilters } from './gate';
import { canFilterLive, LIMITS, type PlanId, type PlanLimits, type QuotaKind, type Term } from './plans';

/**
 * The member's plan, what it allows and what is left today.
 *
 * Real accounts: read from the database (my_plan()), which also enforces the
 * limits (a reaction or a Live call beyond the limit is refused there, not
 * just hidden here). Local demo: kept on this device, announced as a demo.
 */
export interface PlanState {
  /** What applies now (the administrator has everything). */
  plan: PlanId;
  /** What the member pays for (or was given). */
  subscribed: PlanId;
  until: string | null;
  source: 'demo' | 'apple' | 'admin' | null;
  isAdmin: boolean;
  limits: PlanLimits;
  used: Record<QuotaKind, number>;
  resetsAt: string;
  discreetOn: boolean;
  /** Live: may choose gender and city (paid plan or administrator). */
  liveFiltersAllowed: boolean;
  /** Administrator looking at the app as their real (free) plan, to test it. */
  adminPreviewFree?: boolean;
}

/**
 * Payments. `simulated`: demo and test builds, announced as a demo.
 * `closed`: the ZIV API (production) — no Apple / Google purchase is validated
 * by the server yet, so nothing can be bought and everyone is on the free
 * plan, whose limits the server applies.
 */
export const PAYMENTS: 'simulated' | 'closed' = DEMO_MODE ? 'simulated' : 'closed';

export type PaywallReason = 'like' | 'liveFilters' | 'gender' | 'picks' | 'seeLikes' | 'rewind' | 'discreet' | 'otherCity' | 'crossed' | 'direct' | 'browse';
export const openPaywall = (reason: PaywallReason = 'browse') => router.push({ pathname: '/premium', params: { reason } });

const KEY = ['plan'] as const;
const LOCAL = 'ziv.premium';
const deviceTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
const today = () => new Date().toLocaleDateString('en-CA');
const nextMidnight = () => { const d = new Date(); d.setHours(24, 0, 0, 0); return d.toISOString(); };

// ── Local demo (no database) ────────────────────────────────────────────────
type Local = { plan: PlanId; until: string | null; discreet: boolean; previewFree?: boolean; usage: { day: string; like: number; liveCall: number } };
const fresh = (): Local => ({ plan: 'free', until: null, discreet: false, usage: { day: today(), like: 0, liveCall: 0 } });
async function readLocal(): Promise<Local> {
  try {
    const v = JSON.parse((await kv.get(LOCAL)) ?? 'null') as Local | null;
    if (!v) return fresh();
    if (v.until && Date.parse(v.until) < Date.now()) { v.plan = 'free'; v.until = null; }
    if (v.usage?.day !== today()) v.usage = { day: today(), like: 0, liveCall: 0 };
    return v;
  } catch { return fresh(); }
}
const writeLocal = (v: Local) => kv.set(LOCAL, JSON.stringify(v));

let localAdmin = false;
function localState(v: Local): PlanState {
  const admin = localAdmin && !v.previewFree;
  const plan = admin ? 'cercle' : v.plan;
  return {
    plan, subscribed: v.plan, until: v.until, source: v.plan === 'free' ? null : 'demo', isAdmin: admin,
    limits: LIMITS[plan], used: { like: v.usage.like, liveCall: v.usage.liveCall }, resetsAt: nextMidnight(), discreetOn: v.discreet,
    liveFiltersAllowed: canFilterLive(plan, admin), adminPreviewFree: localAdmin && !!v.previewFree,
  };
}

/** Local demo only: counts one use, or refuses like the database does. */
export async function consumeLocal(kind: QuotaKind) {
  if (CLOUD) return;
  const v = await readLocal();
  const s = localState(v);
  const max = kind === 'like' ? s.limits.likesPerDay : s.limits.liveCallsPerDay;
  if (max != null && v.usage[kind] >= max) throw new Error('quota_exceeded');
  v.usage[kind] += 1;
  await writeLocal(v);
}

// ── Real accounts ─────────────────────────────────────────────────────────
type Remote = Omit<PlanState, 'discreetOn' | 'used'> & { used: { like: number; liveCall: number } };
async function readCloud(): Promise<PlanState> {
  const { data: u } = await sb.auth.getSession();
  const id = u.session?.user.id;
  const row = id ? (await sb.from('members').select('privacy, timezone').eq('id', id).maybeSingle<{ privacy: Record<string, unknown>; timezone: string }>()).data : null;
  // Daily limits reset at midnight where the member is.
  if (id && row && row.timezone !== deviceTz()) await sb.from('members').update({ timezone: deviceTz() }).eq('id', id);
  const r = must(await sb.rpc('my_plan')) as Remote;
  return { ...r, discreetOn: row?.privacy?.discreet === true };
}

export function usePlan() {
  localAdmin = useRole() === 'admin';
  return useQuery({
    queryKey: [...KEY, localAdmin],
    queryFn: async () => {
      const s = CLOUD ? await readCloud() : PAYMENTS === 'closed' ? apiState() : localState(await readLocal());
      setChoosesFilters(s.liveFiltersAllowed);
      return s;
    },
    staleTime: 15_000,
  });
}

/** ZIV API: the free plan for everyone; the server counts and refuses beyond the limits. */
function apiState(): PlanState {
  return {
    plan: 'free', subscribed: 'free', until: null, source: null, isAdmin: false, limits: LIMITS.free, used: { like: 0, liveCall: 0 },
    resetsAt: nextMidnight(), discreetOn: false, liveFiltersAllowed: false,
  };
}

/** Refresh after anything that spends a quota. */
export const useRefreshPlan = () => {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: KEY });
};

/** Simulated payment (demo). Real purchases will go through Apple and a server check of the receipt. */
export function useSubscribe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ plan, term }: { plan: Exclude<PlanId, 'free'>; term: Term }) => {
      if (PAYMENTS === 'closed') throw new Error('payments_closed');
      await new Promise((r) => setTimeout(r, 700));
      if (CLOUD) { must(await sb.rpc('subscribe_demo_term', { plan_id: plan, term })); return; }
      const v = await readLocal();
      const until = new Date();
      if (term === '1w') until.setDate(until.getDate() + 7);
      else until.setMonth(until.getMonth() + Number(term[0]));
      await writeLocal({ ...v, plan, until: until.toISOString() });
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}

export function useCancelPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (CLOUD) { must(await sb.rpc('cancel_demo_plan')); return; }
      const v = await readLocal();
      await writeLocal({ ...v, plan: 'free', until: null, discreet: false });
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}

/** Discreet mode (Cercle): only people you noticed can see you. The database applies it. */
export function useSetDiscreet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) => {
      if (CLOUD) {
        const { data: u } = await sb.auth.getSession();
        const id = u.session?.user.id;
        if (!id) throw new Error('signed_out');
        const cur = must(await sb.from('members').select('privacy').eq('id', id).single()) as { privacy: Record<string, unknown> };
        must(await sb.from('members').update({ privacy: { ...(cur.privacy ?? {}), discreet: on } }).eq('id', id));
        return;
      }
      const v = await readLocal();
      await writeLocal({ ...v, discreet: on });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

/**
 * Administrator only: see the app as a free member (Pour toi, Live, offers),
 * then come back. The database reads members.privacy.previewFree (plan_admin()).
 */
export function useSetAdminPreviewFree() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) => {
      if (CLOUD) {
        const { data: u } = await sb.auth.getSession();
        const id = u.session?.user.id;
        if (!id) throw new Error('signed_out');
        const cur = must(await sb.from('members').select('privacy').eq('id', id).single()) as { privacy: Record<string, unknown> };
        must(await sb.from('members').update({ privacy: { ...(cur.privacy ?? {}), previewFree: on } }).eq('id', id));
        return;
      }
      const v = await readLocal();
      await writeLocal({ ...v, previewFree: on });
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}

/**
 * For the Live screens: can this member choose gender and city? If not,
 * `ask()` opens the membership page on that reason. Free Live stays a random
 * worldwide match.
 */
export function useLiveFilters() {
  const plan = usePlan();
  return { allowed: plan.data?.liveFiltersAllowed ?? false, ask: () => openPaywall('liveFilters') };
}

/** Before starting a Live call: counts it, or refuses once today's calls are used. */
export async function startLiveCall() {
  if (CLOUD) { must(await sb.rpc('live_call_start')); return; }
  await consumeLocal('liveCall');
}

// ── Who noticed you ───────────────────────────────────────────────────────
export interface LikesInbox {
  count: number;
  /** How many of them are roses (visible to everyone, free plan included). */
  roses?: number;
  /** Free plan: not everyone at once (enforced by the database). */
  locked: boolean;
  /** Free plan (Avishay, 3/12): one like at a time, as on Hinge; answer or pass to see the next. */
  oneByOne?: boolean;
  /** `target`: the photo or answer of mine they liked ({ kind, id }); see src/social/liked.ts. */
  /** Ordered by the database: roses first, then likes from paid members, then the others (newest first in each).
   *  Free plan: the roses, then the first of the others. */
  items: { from: ProfilePublic; target?: { kind?: 'photo' | 'prompt'; id?: string } | null; comment?: string | null; createdAt: string; rose?: boolean }[];
  demo?: boolean;
}

/** Likes passed in the local demo (kept for the session). */
const demoPassed = new Set<string>();

/** "Pas pour moi" on a like received: it leaves the list; the other person is not told. */
export async function passLike(fromId: string) {
  if (CLOUD) { must(await sb.rpc('pass_like', { from_member: fromId })); return; }
  demoPassed.add(fromId);
}

export function useLikesInbox() {
  const plan = usePlan();
  return useQuery({
    queryKey: ['likes-inbox', plan.data?.plan],
    enabled: !!plan.data,
    queryFn: async (): Promise<LikesInbox> => {
      if (CLOUD) return must(await sb.rpc('likes_inbox')) as LikesInbox;
      // Local demo: three demo profiles, announced as such.
      const picks = DEMO_PICKS.slice(2, 5).map((r) => r.profile);
      const locked = !plan.data!.limits.seeLikes;
      // Each one liked something precise of mine: a photo, or one of my answers.
      const me = meStore.get();
      const targets = [me.prompts[0] ? { kind: 'prompt' as const, id: me.prompts[0].id } : null, me.photos[0] ? { kind: 'photo' as const, id: me.photos[0].id } : null, me.prompts[1] ? { kind: 'prompt' as const, id: me.prompts[1].id } : null];
      const words = [i18n.t('liked.demoComment1'), null, i18n.t('liked.demoComment2')];
      // The first one sent a rose; the second is a paid member: the order the database applies.
      const all = likesOrder(picks.map((p, i) => ({ from: p, rose: i === 0, fromPaid: i === 1, target: targets[i] ?? (me.photos[0] ? { kind: 'photo' as const, id: me.photos[0].id } : null), comment: words[i], createdAt: new Date(Date.now() - (i + 1) * 3_600_000).toISOString() })));
      const open = all.filter((x) => !demoPassed.has(x.from.id));
      const firstOther = open.find((x) => !x.rose);
      return { count: open.length, roses: open.filter((x) => x.rose).length, locked, oneByOne: locked, demo: true,
        items: locked ? [...open.filter((x) => x.rose), ...(firstOther ? [firstOther] : [])] : open };
    },
  });
}
