import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { CREDIT_PACKS, DIRECT_MESSAGE_COST, directIncluded } from '@kapara/config';
import { kv } from '../account/kv';
import { CLOUD, must, sb } from '../cloud/client';
import { demo } from '../social/demo';
import { keys as socialKeys } from '../social/api';
import { PAYMENTS, usePlan } from './store';

/**
 * Credits and direct messages (Avishay, 01/12).
 *
 * Writing to someone without a match: included in Plus and Cercle; on the free
 * plan each direct message costs DIRECT_MESSAGE_COST credit. Answering someone
 * who wrote first, and writing to one's matches, stay free. Until the other
 * person answers, a second message is refused ("wait_for_reply").
 *
 * Real accounts: the database keeps the balance and spends it
 * (send_direct_message, buy_credits_demo, my_credits). Local demo: the balance
 * is kept on this device, announced as a demo. ZIV API (production): nothing
 * can be bought yet (PAYMENTS = 'closed').
 */
export interface CreditsState {
  balance: number;
  /** Direct messages are part of the member's plan (no credit spent). */
  directIncluded: boolean;
  directCost: number;
}

export type DirectResult = { conversationId: string | null; paidWith: 'plan' | 'credit' | 'none' };

const KEY = ['credits'] as const;
const LOCAL = 'ziv.credits';
const readLocal = async () => { try { return Math.max(0, Number(JSON.parse((await kv.get(LOCAL)) ?? '0')) || 0); } catch { return 0; } };
const writeLocal = (n: number) => kv.set(LOCAL, JSON.stringify(n));

export const openCredits = (to?: { id: string; name: string }) => router.push({ pathname: '/credits', params: to ? { to: to.id, name: to.name } : {} });

export function useCredits() {
  const plan = usePlan();
  const included = plan.data ? directIncluded(plan.data.plan, plan.data.isAdmin) : false;
  return useQuery({
    queryKey: [...KEY, included],
    enabled: !!plan.data,
    staleTime: 15_000,
    queryFn: async (): Promise<CreditsState> => {
      if (CLOUD) return must(await sb.rpc('my_credits')) as CreditsState;
      return { balance: PAYMENTS === 'closed' ? 0 : await readLocal(), directIncluded: included, directCost: DIRECT_MESSAGE_COST };
    },
  });
}

/** Simulated purchase (demo and test builds). Real purchases will go through Apple and a server check of the receipt. */
export function useBuyCredits() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (credits: number) => {
      if (PAYMENTS === 'closed') throw new Error('payments_closed');
      if (!CREDIT_PACKS.some((p) => p.credits === credits)) throw new Error('invalid_pack');
      await new Promise((r) => setTimeout(r, 600));
      if (CLOUD) { must(await sb.rpc('buy_credits_demo', { quantity: credits })); return; }
      await writeLocal((await readLocal()) + credits);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

/**
 * Writes directly to a profile. The server decides what it costs; the app only
 * explains it. Errors: credits_required, wait_for_reply, conversation_closed,
 * demo_profile, not_visible, payments_closed.
 */
export function useSendDirect() {
  const qc = useQueryClient();
  const plan = usePlan();
  return useMutation({
    mutationFn: async ({ to, body }: { to: string; body: string }): Promise<DirectResult> => {
      const text = body.trim();
      if (!text) throw new Error('invalid_body');
      if (CLOUD) {
        const r = must(await sb.rpc('send_direct_message', { to_member: to, body: text })) as { conversationId: string; paidWith: DirectResult['paidWith'] };
        return { conversationId: r.conversationId, paidWith: r.paidWith };
      }
      if (PAYMENTS === 'closed') throw new Error('payments_closed');
      // Local demo: same rules as the database, on this device.
      const included = plan.data ? directIncluded(plan.data.plan, plan.data.isAdmin) : false;
      const existing = (await demo.conversations()).find((c) => c.other.id === to);
      const balance = await readLocal();
      if (!existing && !included && balance < DIRECT_MESSAGE_COST) throw new Error('credits_required');
      const r = await demo.direct(to, text);
      if (!r.created) return { conversationId: r.conversationId, paidWith: 'none' };
      if (included) return { conversationId: r.conversationId, paidWith: 'plan' };
      await writeLocal(balance - DIRECT_MESSAGE_COST);
      return { conversationId: r.conversationId, paidWith: 'credit' };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: socialKeys.conversations });
    },
  });
}
