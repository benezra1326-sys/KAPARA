// Alerte de modération : prévient l'équipe sur Telegram à chaque nouveau signalement.
// Appelée par la base (déclencheur reports_alert, extension pg_net), jamais par l'app.
// Déployer sans vérification JWT (verify_jwt = false) : la fonction ne fait confiance qu'à la base,
// elle relit elle-même le signalement et ignore tout signalement inconnu ou de plus de 5 minutes.
// Secrets à définir (Edge Functions › Secrets) : TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.
// Sans eux, la fonction ne fait rien et le dit (« not_configured ») : aucune fausse alerte.
// Le message ne contient aucune donnée personnelle : motif, contexte et nombre de signalements ouverts.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const REASONS: Record<string, string> = {
  harassment: 'harcèlement', fake_profile: 'faux profil', ai_generated: 'profil généré par IA', scam: 'arnaque', inappropriate_content: 'contenu déplacé',
  hateful: 'propos haineux', underage: 'personne mineure', safety_concern: 'sécurité', inappropriate: 'comportement déplacé', other: 'autre',
};
const CONTEXTS: Record<string, string> = {
  profile: 'un profil', conversation: 'une conversation', live: 'un appel Live', crossed: 'Croisés', introduction: 'une présentation',
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { ok: false });
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const chat = Deno.env.get('TELEGRAM_CHAT_ID');
  if (!token || !chat) return json(200, { ok: false, reason: 'not_configured' });

  let id = '';
  try { id = String((await req.json())?.report_id ?? ''); } catch { /* corps illisible */ }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json(400, { ok: false });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: r } = await db.from('reports').select('reason, context, created_at').eq('id', id).maybeSingle();
  if (!r || Date.now() - new Date(r.created_at).getTime() > 5 * 60_000) return json(200, { ok: false, reason: 'ignored' });
  const { count } = await db.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'open');

  const text = `ZIV : nouveau signalement (${REASONS[r.reason] ?? r.reason}) depuis ${CONTEXTS[r.context] ?? r.context}.\n`
    + `${count ?? '?'} signalement(s) ouvert(s). À traiter sous 24 h : Moi › Administration › Signalements.`;
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text }),
  });
  return json(200, { ok: res.ok });
});
