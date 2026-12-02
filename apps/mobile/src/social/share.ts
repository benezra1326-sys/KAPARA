import { APP } from '@kapara/config';
import { Platform, Share } from 'react-native';
import { kv } from '../account/kv';
import { CLOUD, sb, must } from '../cloud/client';
import { DEMO_PICKS, DEMO_PROFILES } from '../demo/profiles';

/**
 * "Partager ce profil": a member plays matchmaker and sends a friend a link.
 * The link carries a random token (never the member's id). Opening it:
 * signed in, the friend lands on the profile if both people's "Je recherche"
 * match and nothing hides it (blocks, pause, discreet); signed out, a preview
 * with first names only, then sign-up, then the profile.
 */

/** A link waiting for sign-up / onboarding to finish. */
const PENDING = 'ziv.pendingShare';
export const pendingShare = {
  get: () => kv.get(PENDING),
  set: (token: string | null) => kv.set(PENDING, token),
};

/** Without the real backend (local demo), the token simply names the demo profile. */
const DEMO_PREFIX = 'd-';
const demoProfile = (token: string) => {
  if (!token.startsWith(DEMO_PREFIX)) return null;
  const id = token.slice(DEMO_PREFIX.length);
  return DEMO_PICKS.find((r) => r.profile.id === id)?.profile ?? DEMO_PROFILES[id] ?? null;
};

const base = () => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : APP.webUrl);
export const shareUrl = (token: string) => `${base()}/s/${encodeURIComponent(token)}`;

async function tokenFor(profileId: string): Promise<string> {
  if (CLOUD) return must(await sb.rpc('share_profile', { target: profileId })) as string;
  return `${DEMO_PREFIX}${profileId}`;
}

export type ShareOutcome = 'shared' | 'copied' | 'dismissed';

/**
 * Opens the phone's share sheet (iMessage, WhatsApp…). On a browser without
 * one, the message is copied instead.
 */
export async function shareProfile(profileId: string, message: (url: string) => string): Promise<ShareOutcome> {
  const url = shareUrl(await tokenFor(profileId));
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
  // iOS shows the link as a rich preview when it is passed separately.
  const r = await Share.share(Platform.OS === 'ios' ? { message: message(''), url } : { message: text });
  return r.action === Share.dismissedAction ? 'dismissed' : 'shared';
}

export type SharePreview =
  | { status: 'ok'; firstName: string; regionCode?: string; sharedBy?: string }
  | { status: 'unavailable' };

/** What a signed-out visitor may see: first names and city, nothing else. */
export async function previewShare(token: string): Promise<SharePreview> {
  if (CLOUD) return must(await sb.rpc('shared_profile_preview', { share_token: token })) as SharePreview;
  const p = demoProfile(token);
  return p ? { status: 'ok', firstName: p.firstName, regionCode: p.regionCode } : { status: 'unavailable' };
}

export type ShareOpen =
  | { status: 'ok'; id: string; firstName: string; sharedBy?: string }
  | { status: 'not_seeking'; firstName: string; sharedBy?: string }
  | { status: 'self' | 'unavailable'; sharedBy?: string };

/** Where a signed-in member goes, or why not. */
export async function openShare(token: string): Promise<ShareOpen> {
  if (CLOUD) return must(await sb.rpc('open_shared_profile', { share_token: token })) as ShareOpen;
  const p = demoProfile(token);
  return p ? { status: 'ok', id: p.id, firstName: p.firstName } : { status: 'unavailable' };
}
