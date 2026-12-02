import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { Like } from '@kapara/shared';
import { ROSES_FREE_PER_MONTH, type RosePack } from '@kapara/config';
import { useRole } from '../account';
import { kv } from '../account/kv';
import { CLOUD, must, sb } from '../cloud/client';
import { PAYMENTS } from './store';

/**
 * Roses: one free each calendar month, more to buy. A rose puts the like
 * first in the other person's "Ils vous ont remarqué", shown apart.
 *
 * Real accounts: the database keeps the balance and spends it (send_rose()),
 * the app only shows it. Local demo: kept on this device, announced as a demo.
 */
export interface RoseState {
  /** The free rose of this month: 1 if still there, else 0. */
  free: number;
  /** Bought roses left (they never expire). */
  bought: number;
  freePerMonth: number;
  /** When the next free rose arrives (first day of next month, local time). */
  nextFreeAt: string;
}
export const rosesLeft = (r?: RoseState | null) => (r ? r.free + r.bought : 0);

export const openRoses = () => router.push('/roses');

const KEY = ['roses'] as const;
const LOCAL = 'ziv.roses';
const month = () => new Date().toLocaleDateString('en-CA').slice(0, 7);
const nextMonth = () => { const d = new Date(); d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0, 0, 0); return d.toISOString(); };

// ── Local demo ──────────────────────────────────────────────────────────────
type Local = { freeUsedMonth: string | null; bought: number; sent: string[] };
async function readLocal(): Promise<Local> {
  try { return { freeUsedMonth: null, bought: 0, sent: [], ...(JSON.parse((await kv.get(LOCAL)) ?? '{}') as Partial<Local>) }; }
  catch { return { freeUsedMonth: null, bought: 0, sent: [] }; }
}
const writeLocal = (v: Local) => kv.set(LOCAL, JSON.stringify(v));
let localAdmin = false;
const localState = (v: Local): RoseState => ({
  free: localAdmin || v.freeUsedMonth !== month() ? 1 : 0, bought: v.bought, freePerMonth: ROSES_FREE_PER_MONTH, nextFreeAt: nextMonth(),
});

export function useRoses() {
  localAdmin = useRole() === 'admin';
  return useQuery({
    queryKey: [...KEY, localAdmin],
    queryFn: async (): Promise<RoseState> => {
      if (CLOUD) return must(await sb.rpc('my_roses')) as RoseState;
      // ZIV API (production): roses are not open there yet; one free rose is shown, the server will apply it.
      return localState(await readLocal());
    },
    staleTime: 15_000,
  });
}

/** Send a rose on one photo or one answer, with an optional word. The free rose goes first. */
export function useSendRose() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (like: Like): Promise<{ matched: boolean; conversationId?: string }> => {
      if (CLOUD) {
        const r = must(await sb.rpc('send_rose', { to_member: like.toProfileId, target: like.target, comment: like.comment ?? null })) as { matched: boolean; conversationId: string | null };
        return { matched: r.matched, conversationId: r.conversationId ?? undefined };
      }
      await new Promise((r) => setTimeout(r, 450));
      const v = await readLocal();
      if (v.sent.includes(like.toProfileId)) throw new Error('rose_already_sent');
      if (!localAdmin) {
        if (v.freeUsedMonth !== month()) v.freeUsedMonth = month();
        else if (v.bought > 0) v.bought -= 1;
        else throw new Error('no_roses');
      }
      v.sent.push(like.toProfileId);
      await writeLocal(v);
      return { matched: false };
    },
    onSuccess: (r) => { if (r.matched) void qc.invalidateQueries({ queryKey: ['conversations'] }); },
    onSettled: () => void qc.invalidateQueries({ queryKey: KEY }),
  });
}

/**
 * Buying roses. Simulated in the demo (no payment, announced as such);
 * closed in production until Apple purchases are checked by the server.
 */
export function useBuyRoses() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (quantity: RosePack) => {
      if (PAYMENTS === 'closed') throw new Error('payments_closed');
      await new Promise((r) => setTimeout(r, 700));
      if (CLOUD) { must(await sb.rpc('buy_roses_demo', { quantity })); return; }
      const v = await readLocal();
      await writeLocal({ ...v, bought: v.bought + quantity });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export const isRoseAlreadySent = (e: unknown) => e instanceof Error && /rose_already_sent/.test(e.message);
