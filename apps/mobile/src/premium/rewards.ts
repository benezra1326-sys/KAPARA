import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { APP, FOUNDER_SEATS, GIFT_DAYS } from '@kapara/config';
import { Platform, Share } from 'react-native';
import { kv } from '../account/kv';
import { CLOUD, must, sb } from '../cloud/client';
import { usePlan } from './store';

/**
 * Earned weeks of Plus and the founder price (Avishay, 3/12).
 *
 * - One week of Plus when one's profile is verified, one more for each invited
 *   friend who gets verified. The database grants them itself when the
 *   profile's "verified" flag is set (plan_gifts); the app only shows them.
 * - Inviting: a personal link /i/<code>. The friend's account is tied to it
 *   once, within 30 days of signing up, before being verified (redeem_invite).
 * - Founder price: the first FOUNDER_SEATS subscribers keep their price for life.
 *
 * Local demo (no database): nothing is earned, announced as a demo.
 */
export interface Rewards {
  verified: boolean;
  gifts: { reason: 'verified' | 'friend_verified'; days: number; grantedAt: string }[];
  friendsInvited: number;
  friendsVerified: number;
  invitedBy: string | null;
  founder: boolean;
  founderSeatsLeft: number;
  demo?: boolean;
}

export { GIFT_DAYS };
const KEY = ['rewards'] as const;

export function useRewards() {
  const plan = usePlan();
  return useQuery({
    queryKey: [...KEY, plan.data?.subscribed],
    enabled: !!plan.data,
    staleTime: 30_000,
    queryFn: async (): Promise<Rewards> => {
      if (CLOUD) return must(await sb.rpc('my_rewards')) as Rewards;
      return {
        verified: false, gifts: [], friendsInvited: 0, friendsVerified: 0, invitedBy: null,
        founder: plan.data?.subscribed !== 'free', founderSeatsLeft: FOUNDER_SEATS, demo: true,
      };
    },
  });
}

const base = () => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : APP.webUrl);
export const inviteUrl = (code: string) => `${base()}/i/${encodeURIComponent(code)}`;

/** Opens the share sheet with the member's personal invitation link (copied on a browser without one). */
export async function shareInvite(message: (url: string) => string): Promise<'shared' | 'copied' | 'dismissed'> {
  const code = CLOUD ? (must(await sb.rpc('my_invite_code')) as string) : 'demo0000';
  const url = inviteUrl(code);
  const text = message(url);
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav?.share) {
      try { await nav.share({ text }); return 'shared'; } catch (e) {
        if ((e as Error)?.name === 'AbortError') return 'dismissed';
      }
    }
    await nav?.clipboard?.writeText(text);
    return 'copied';
  }
  const r = await Share.share(Platform.OS === 'ios' ? { message: message(''), url } : { message: text });
  return r.action === Share.dismissedAction ? 'dismissed' : 'shared';
}

/** An invitation link opened before sign-up: kept until the profile is ready. */
const PENDING = 'ziv.pendingInvite';
export const pendingInvite = {
  get: () => kv.get(PENDING),
  set: (code: string | null) => kv.set(PENDING, code),
};

export type RedeemStatus = 'ok' | 'self' | 'already' | 'too_late' | 'unknown';

/** Ties this account to the friend who invited it (once). Local demo: nothing to tie. */
export async function redeemInvite(code: string): Promise<{ status: RedeemStatus; inviter?: string }> {
  if (!CLOUD) return { status: 'unknown' };
  return must(await sb.rpc('redeem_invite', { invite_code: code })) as { status: RedeemStatus; inviter?: string };
}

/** After sign-up: uses a kept invitation link, then forgets it whatever the outcome. */
export function useRedeemPending() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const code = await pendingInvite.get();
      if (!code) return null;
      try { return await redeemInvite(code); } finally { await pendingInvite.set(null); }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
