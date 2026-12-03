// Envoi d'une photo de profil. Seul chemin d'écriture dans le bucket `photos` :
// les membres n'ont plus le droit d'y écrire directement (supabase/manual/20261203-photos-par-le-serveur-seulement.sql).
//
// 1. Le membre est identifié par son jeton (jamais par un identifiant envoyé par l'app).
// 2. Le fichier doit être un vrai JPEG (vérifié octet par octet, pas sur le type annoncé).
// 3. Les métadonnées (EXIF, position GPS, téléphone, commentaires) et tout fichier caché
//    collé derrière l'image sont retirés avant l'enregistrement.
// 4. Limites : 5 Mo, 4096 px de côté, 24 photos stockées et 30 envois par heure par membre.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { sanitizeJpeg } from './jpeg.ts';

const ORIGINS = new Set(['https://ziv-demo.vercel.app', 'https://motek-demo.vercel.app', 'http://localhost:8081', 'http://localhost:19006']);
const MAX_STORED = 24;
const MAX_PER_HOUR = 30;

function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  return {
    'access-control-allow-origin': ORIGINS.has(origin) ? origin : 'https://ziv-demo.vercel.app',
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'origin',
  };
}

function log(event: string, data: Record<string, unknown>) {
  console.warn(JSON.stringify({ ziv_security: event, ...data }));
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

  const url = Deno.env.get('SUPABASE_URL')!;
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { code: 'signed_out' });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: who, error: authError } = await admin.auth.getUser(token);
  const uid = who?.user?.id;
  if (authError || !uid) return json(401, { code: 'signed_out' });

  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > 5 * 1024 * 1024) return json(413, { code: 'photo_too_large' });
  const raw = new Uint8Array(await req.arrayBuffer());
  const clean = sanitizeJpeg(raw);
  if (!clean.ok) {
    log('photo_refused', { uid, code: clean.code, size: raw.length, head: [...raw.subarray(0, 4)].map((b) => b.toString(16)).join('') });
    return json(clean.code === 'too_large' ? 413 : 415, { code: `photo_${clean.code}` });
  }

  const bucket = admin.storage.from('photos');
  const { data: files, error: listError } = await bucket.list(uid, { limit: 100 });
  if (listError) return json(500, { code: 'photo_upload_failed' });
  const hourAgo = Date.now() - 3600_000;
  const recent = (files ?? []).filter((f) => f.created_at && Date.parse(f.created_at) > hourAgo).length;
  if ((files ?? []).length >= MAX_STORED || recent >= MAX_PER_HOUR) {
    log('photo_rate_limited', { uid, stored: files?.length ?? 0, recent });
    return json(429, { code: 'photo_rate_limited' });
  }

  const rand = crypto.getRandomValues(new Uint8Array(6)).reduce((s, b) => s + b.toString(36).padStart(2, '0'), '');
  const path = `${uid}/${Date.now()}-${rand}.jpg`;
  const { error } = await bucket.upload(path, clean.bytes, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' });
  if (error) return json(500, { code: 'photo_upload_failed' });
  if (clean.removed.length) log('photo_cleaned', { uid, removed: clean.removed });
  return json(200, { path, url: bucket.getPublicUrl(path).data.publicUrl, width: clean.width, height: clean.height });
});
