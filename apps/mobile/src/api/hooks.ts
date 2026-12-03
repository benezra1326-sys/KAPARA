import { useBrowseRegion } from '../me/browse';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Like, ProfilePublic, Recommendation } from '@kapara/shared';
import { DEMO_PICKS, DEMO_PROFILES, demoPicksIn } from '../demo/profiles';
import { meStore } from '../me/store';
import { api, DEMO_MODE } from './client';
import { CLOUD, must, sb } from '../cloud/client';
import { cloud } from '../cloud/data';
import { consumeLocal } from '../premium/store';

/** Today's picks in the member's current city (changing city is free). */
export function useForYou() {
  // Own city by default; another city only after the plan check (see CitySheet).
  const regionCode = useBrowseRegion().code;
  return useQuery({
    queryKey: ['for-you', regionCode],
    queryFn: async (): Promise<Recommendation[]> => {
      if (CLOUD) return cloud.forYou(regionCode);
      if (DEMO_MODE) return demoPicksIn(regionCode, meStore.get());
      // The API returns today's picks already filtered for the viewer (visibility, consents, blocks).
      const r = await api<{ picks: Recommendation[] }>('/for-you');
      return r.picks.filter((p) => !p.profile.regionCode || p.profile.regionCode === regionCode);
    },
  });
}

/** Reaction to a photo or an answer. Demo: simulated locally, nothing is sent. */
export function useSendLike() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (like: Like): Promise<{ matched: boolean; conversationId?: string }> => {
      if (CLOUD) return cloud.like(like);
      if (DEMO_MODE) { await consumeLocal('like'); await new Promise((r) => setTimeout(r, 450)); return { matched: false }; }
      return api<{ matched: boolean; conversationId?: string }>('/for-you/like', { method: 'POST', body: JSON.stringify(like) });
    },
    // A mutual like opens a conversation: Messages shows it right away.
    onSuccess: (r) => { if (r.matched) void qc.invalidateQueries({ queryKey: ['conversations'] }); },
    // What is left today (reactions) changes with every reaction, refused ones included.
    onSettled: () => void qc.invalidateQueries({ queryKey: ['plan'] }),
  });
}

/**
 * A word added after a like already sent (the like went with one gesture).
 * It does not count a second reaction and keeps the liked photo or answer.
 * Cloud: like_add_word() (the client has no UPDATE right on likes).
 * API: the same like again, with the word (an existing like is not counted twice).
 */
export function useAddLikeWord() {
  return useMutation({
    mutationFn: async (b: { like: Like; word: string }): Promise<void> => {
      const word = b.word.trim();
      if (!word) return;
      if (CLOUD) { must(await sb.rpc('like_add_word', { to_member: b.like.toProfileId, word })); return; }
      if (DEMO_MODE) { await new Promise((r) => setTimeout(r, 350)); return; }
      await api('/for-you/like', { method: 'POST', body: JSON.stringify({ ...b.like, comment: word }) });
    },
  });
}

/** Voluntary feedback on a suggestion ("not for me"). Recorded server-side; the profile is not shown again. */
export function useSuggestionFeedback() {
  return useMutation({
    mutationFn: async (b: { subjectId: string; signal: 'more_like_this' | 'not_for_me' }) => {
      if (DEMO_MODE) return { ok: true };
      return api<{ ok: boolean }>('/for-you/feedback', { method: 'POST', body: JSON.stringify(b) });
    },
  });
}

/** One profile, as the API filters it for the viewer. */
export function useProfile(id: string | undefined) {
  return useQuery({
    queryKey: ['profile', id],
    enabled: !!id,
    queryFn: async (): Promise<ProfilePublic | null> => {
      if (CLOUD) return cloud.profile(id!);
      if (DEMO_MODE) return DEMO_PICKS.find((r) => r.profile.id === id)?.profile ?? DEMO_PROFILES[id!] ?? null;
      return api<ProfilePublic>(`/profiles/${id}`);
    },
  });
}
