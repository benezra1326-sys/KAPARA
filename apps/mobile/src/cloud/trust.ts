import { CLOUD, sb } from './client';

/**
 * Trust before launch (selfie verification, review of new profiles, founder
 * members, Live gate). Database: supabase/migrations/20261203230000_ziv_confiance.sql,
 * selfie upload: supabase/functions/selfie. Without the real backend these
 * features are announced as unavailable, never simulated as real.
 */

export const POSES = ['peace', 'thumb_up', 'hand_on_cheek', 'three_fingers', 'point_up', 'wave'] as const;
export type Pose = (typeof POSES)[number];
export type VerificationStatus = 'none' | 'awaiting_selfie' | 'pending' | 'approved' | 'rejected' | 'rate_limited';
export type Verification = { status: VerificationStatus; pose?: Pose; rejectReason?: 'no_match' | 'wrong_pose' | 'unclear' | 'other' | null };

const fail = (error: { message: string } | null) => { if (error) throw Object.assign(new Error(error.message), { code: error.message }); };

export async function myVerification(): Promise<Verification> {
  if (!CLOUD) return { status: 'none' };
  const { data, error } = await sb.rpc('my_verification');
  fail(error);
  return data as Verification;
}

/** Starts (or resumes) a verification: the server draws the gesture to make on the selfie. */
export async function startVerification(): Promise<Verification> {
  const { data, error } = await sb.rpc('verification_start');
  fail(error);
  return data as Verification;
}

/** Sends the selfie (JPEG already re-encoded on the phone). */
export async function sendSelfie(uri: string): Promise<void> {
  const blob = await (await fetch(uri)).blob();
  const { error } = await sb.functions.invoke('selfie', { body: blob, headers: { 'content-type': 'image/jpeg' } });
  if (error) {
    let code = 'selfie_failed';
    try { code = ((await (error as { context?: Response }).context?.json()) as { code?: string })?.code ?? code; } catch { /* keep generic */ }
    throw Object.assign(new Error(code), { code });
  }
}

export type Welcome = { firstName: string; joinedAt: string; number: number; founder: boolean; verified: boolean; review: 'pending' | 'approved' | 'rejected' };

export async function myWelcome(): Promise<Welcome | null> {
  if (!CLOUD) return null;
  const { data, error } = await sb.rpc('my_welcome');
  fail(error);
  return (data as Welcome | null) ?? null;
}

export type LiveGate = { gate: null | 'verify_required' | 'closed' | 'under_review' | 'not_available'; nextStart?: string | null; endsAt?: string | null; mode?: 'open' | 'slots'; admin?: boolean };

/** Whether Live is open for me now. Older databases (function missing): open, as before. */
export async function liveStatus(): Promise<LiveGate> {
  if (!CLOUD) return { gate: null };
  const { data, error } = await sb.rpc('live_status');
  if (error) return { gate: null };
  return data as LiveGate;
}

// ---- administration ----

export type PendingVerification = { id: string; memberId: string; firstName: string; photos: { url: string }[]; pose: Pose; selfiePath: string; submittedAt: string; selfieUrl?: string };
export type PendingReview = { memberId: string; firstName: string; regionCode: string; age: number | null; headline: string | null; photos: { url: string }[]; prompts: { id: string; answer: string }[]; onboarded: boolean; createdAt: string };

export async function adminVerifications(): Promise<PendingVerification[]> {
  const { data, error } = await sb.rpc('admin_verifications');
  fail(error);
  const list = (data ?? []) as PendingVerification[];
  // Private bucket: a short-lived signed link, readable by administrators only.
  return Promise.all(list.map(async (v) => {
    const { data: signed } = await sb.storage.from('selfies').createSignedUrl(v.selfiePath, 600);
    return { ...v, selfieUrl: signed?.signedUrl };
  }));
}

export async function decideVerification(id: string, approve: boolean, reason?: 'no_match' | 'wrong_pose' | 'unclear' | 'other') {
  const { data, error } = await sb.rpc('admin_decide_verification', { request: id, approve, reason: reason ?? null });
  fail(error);
  const path = (data as { selfiePath?: string | null })?.selfiePath;
  // The selfie is only kept for the decision.
  if (path) await sb.storage.from('selfies').remove([path]);
}

export async function adminReviews(): Promise<PendingReview[]> {
  const { data, error } = await sb.rpc('admin_reviews');
  fail(error);
  return (data ?? []) as PendingReview[];
}

export async function decideReview(memberId: string, approve: boolean) {
  const { error } = await sb.rpc('admin_decide_review', { member: memberId, approve });
  fail(error);
}

export type TrustSettings = { reviewNewProfiles: boolean; liveVerifiedOnly: boolean; liveMode: 'open' | 'slots'; liveSlots: LiveSlot[]; founderLimit: number };
export type LiveSlot = { dow: number; start: string; end: string };
const KEYS = { reviewNewProfiles: 'review_new_profiles', liveVerifiedOnly: 'live_verified_only', liveMode: 'live_mode', liveSlots: 'live_slots', founderLimit: 'founder_limit' } as const;

export async function loadTrustSettings(): Promise<TrustSettings | null> {
  if (!CLOUD) return null;
  const { data, error } = await sb.from('app_settings').select('key, value').in('key', Object.values(KEYS));
  if (error) return null;
  const v = (k: string) => (data as { key: string; value: unknown }[]).find((x) => x.key === k)?.value;
  return {
    reviewNewProfiles: v(KEYS.reviewNewProfiles) === true,
    liveVerifiedOnly: v(KEYS.liveVerifiedOnly) === true,
    liveMode: v(KEYS.liveMode) === 'slots' ? 'slots' : 'open',
    liveSlots: Array.isArray(v(KEYS.liveSlots)) ? (v(KEYS.liveSlots) as LiveSlot[]) : [],
    founderLimit: typeof v(KEYS.founderLimit) === 'number' ? (v(KEYS.founderLimit) as number) : 1000,
  };
}

export async function saveTrustSetting<K extends keyof TrustSettings>(k: K, value: TrustSettings[K]) {
  const { error } = await sb.from('app_settings').upsert({ key: KEYS[k], value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  fail(error);
}
