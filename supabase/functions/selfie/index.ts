// Selfie de vérification. Seul chemin d'écriture dans le bucket privé `selfies`.
//
// 1. Le membre est identifié par son jeton (jamais par un identifiant envoyé par l'app).
// 2. Il doit avoir une demande en attente de selfie (verification_start, qui tire le geste).
// 3. Le fichier doit être un vrai JPEG ; les métadonnées sont retirées (même nettoyage que les photos).
// 4. Le selfie n'est lisible que par un administrateur, et supprimé dès sa décision.
//    Aucune empreinte du visage n'est calculée ni conservée.
// Déploiement : `supabase functions deploy selfie` (vérification du jeton par la fonction elle-même).
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { sanitizeJpeg } from '../photo/jpeg.ts';

const ORIGINS = new Set(['https://ziv-demo.vercel.app', 'https://motek-demo.vercel.app', 'http://localhost:8081', 'http://localhost:19006']);

function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  return {
    'access-control-allow-origin': ORIGINS.has(origin) ? origin : 'https://ziv-demo.vercel.app',
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'origin',
  };
}

Deno.serve(async (req) => {
  const cors = corsFor(req);
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'content-type': 'application/json', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' },
    });
  const origin = req.headers.get('origin');
  if (origin && !ORIGINS.has(origin)) return json(403, { code: 'origin_not_allowed' });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { code: 'method_not_allowed' });

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { code: 'signed_out' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: who, error: authError } = await admin.auth.getUser(token);
  const uid = who?.user?.id;
  if (authError || !uid) return json(401, { code: 'signed_out' });

  const { data: request } = await admin.from('verification_requests').select('id')
    .eq('member_id', uid).eq('status', 'awaiting_selfie').order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!request) return json(409, { code: 'no_verification_started' });

  if (Number(req.headers.get('content-length') ?? '0') > 5 * 1024 * 1024) return json(413, { code: 'photo_too_large' });
  const clean = sanitizeJpeg(new Uint8Array(await req.arrayBuffer()));
  if (!clean.ok) return json(clean.code === 'too_large' ? 413 : 415, { code: `photo_${clean.code}` });

  const rand = crypto.getRandomValues(new Uint8Array(8)).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '');
  const path = `${uid}/${Date.now()}-${rand}.jpg`;
  const bucket = admin.storage.from('selfies');
  const { error } = await bucket.upload(path, clean.bytes, { contentType: 'image/jpeg', upsert: false });
  if (error) return json(500, { code: 'photo_upload_failed' });

  const { error: updateError } = await admin.from('verification_requests')
    .update({ selfie_path: path, status: 'pending', submitted_at: new Date().toISOString() })
    .eq('id', request.id).eq('status', 'awaiting_selfie');
  if (updateError) {
    await bucket.remove([path]);
    return json(500, { code: 'photo_upload_failed' });
  }
  return json(200, { status: 'pending' });
});
