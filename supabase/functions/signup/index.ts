// Création de compte par e-mail et mot de passe.
// Les e-mails de confirmation de Supabase ne partent pas encore vers n'importe quelle adresse
// (pas de service d'envoi branché) : le compte est donc créé déjà confirmé, sauf pour les
// adresses administrateur, qui doivent toujours être prouvées (lien de confirmation, ou Google).
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

// Seuls les sites de ZIV peuvent appeler cette fonction depuis un navigateur (l'app native n'envoie pas d'Origin).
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
const reply = (cors: Record<string, string>) => (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'content-type': 'application/json', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' },
  });

// Mots de passe trop connus (tête des listes de fuites) : refusés même s'ils font 8 caractères.
const COMMON = new Set([
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', 'password', 'password1', 'motdepasse',
  'azertyui', 'azertyuiop', 'qwertyui', 'qwertyuiop', 'iloveyou', 'sunshine', 'princess', 'football', 'baseball',
  'welcome1', 'abcdefgh', 'abcd1234', 'qwerty123', 'azerty123', 'shalom123', 'jerusalem', 'loveyou1', 'aaaaaaaa',
]);
function weak(password: string, email: string) {
  const p = password.toLowerCase();
  return COMMON.has(p) || /^(.)\1+$/.test(p) || p === email || p === email.split('@')[0];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  if (hits.size > 10_000) hits.clear(); // mémoire bornée
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 10;
}

async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  const cors = corsFor(req);
  const json = reply(cors);
  const origin = req.headers.get('origin');
  if (origin && !ORIGINS.has(origin)) return json(403, { code: 'origin_not_allowed' });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { code: 'method_not_allowed' });
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (limited(ip)) {
    console.warn(JSON.stringify({ ziv_security: 'signup_rate_limited', ip_hash: (await sha256(ip)).slice(0, 16) }));
    return json(429, { code: 'rate_limited' });
  }

  if (Number(req.headers.get('content-length') ?? '0') > 4096) return json(413, { code: 'too_large' });
  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!EMAIL.test(email) || email.length > 254) return json(400, { code: 'invalid_email' });
  if (password.length < 8 || password.length > 72) return json(400, { code: 'weak_password' });
  if (weak(password, email)) return json(400, { code: 'common_password' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const { data: isAdmin } = await admin.from('admin_email_hashes').select('hash').eq('hash', await sha256(email)).maybeSingle();
  if (isAdmin) return json(200, { flow: 'confirm' });

  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) return json(409, { code: 'already_registered' });
    return json(400, { code: 'signup_failed' });
  }
  return json(200, { flow: 'created' });
});
