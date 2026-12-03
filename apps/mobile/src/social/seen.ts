import { useEffect, useSyncExternalStore } from 'react';
import type { ConversationSummary } from '@kapara/shared';
import { kv } from '../account/kv';
import { useLikesInbox } from '../premium/store';
import { useConversations } from './api';

/**
 * What this member has already looked at, kept on this device only. It drives
 * the small dot on the Messages tab ("something new for you"). It is never sent
 * anywhere: the other person sees nothing (no read receipts in ZIV).
 */
const KEY = 'ziv.seen';
type Seen = { at: Record<string, string>; likes: number; ready: boolean };
let seen: Seen = { at: {}, likes: 0, ready: false };
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const save = () => { void kv.set(KEY, JSON.stringify({ at: seen.at, likes: seen.likes })); };
void kv.get(KEY).then((v) => {
  try { if (v) { const p = JSON.parse(v) as Partial<Seen>; seen = { at: p.at ?? {}, likes: p.likes ?? 0, ready: true }; } } catch { /* start fresh */ }
  loaded = true; emit();
});

const lastAt = (c: ConversationSummary) => c.lastMessage?.createdAt ?? c.createdAt;

/** Something the member has not looked at yet: a new match, or a message from the other person. */
export function isUnseen(c: ConversationSummary) {
  const at = seen.at[c.id];
  if (!at) return true;
  return !c.lastMessage?.mine && new Date(lastAt(c)).getTime() > new Date(at).getTime();
}

export const seenStore = {
  get: () => seen,
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  conversation(id: string) { seen = { ...seen, at: { ...seen.at, [id]: new Date().toISOString() } }; save(); emit(); },
  likes(count: number) { if (count === seen.likes) return; seen = { ...seen, likes: count }; save(); emit(); },
  /** First launch with this feature: what already exists counts as seen, so no false dot. */
  start(convs: ConversationSummary[], likes: number) {
    if (!loaded || seen.ready) return;
    const now = new Date().toISOString();
    seen = { at: Object.fromEntries(convs.map((c) => [c.id, now])), likes, ready: true }; save(); emit();
  },
};

export const useSeen = () => useSyncExternalStore(seenStore.subscribe, seenStore.get, seenStore.get);

/** The dot on the Messages tab: a new match, a new message, or more people who noticed you. */
export function useHasNew() {
  const s = useSeen();
  const convs = useConversations();
  const likes = useLikesInbox();
  useEffect(() => { if (convs.data && likes.data && !s.ready) seenStore.start(convs.data, likes.data.count); }, [convs.data, likes.data, s.ready]);
  if (!s.ready) return false;
  return (convs.data ?? []).some(isUnseen) || (likes.data?.count ?? 0) > s.likes;
}
