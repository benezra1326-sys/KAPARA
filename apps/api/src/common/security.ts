import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logger } from '@nestjs/common';
import { list, type Env } from './env';

/** The few Express members used here (no @types/express needed). */
type Request = IncomingMessage & { ip?: string; path: string };
type Response = ServerResponse & { status(code: number): Response; json(body: unknown): Response };
type NextFunction = () => void;

/**
 * Protections HTTP de l'API (sans dépendance externe) :
 * en-têtes de sécurité, sites autorisés (CORS), limite globale de requêtes par adresse IP.
 */

/** En-têtes posés sur toutes les réponses. L'API ne sert que du JSON (et des photos en local). */
export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

export function securityHeaders(e: Pick<Env, 'NODE_ENV'>) {
  return (req: Request, res: Response, next: NextFunction) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    if (e.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
      // HTTPS obligatoire : derrière un proxy (Fly, Render, Railway…), x-forwarded-proto dit ce qu'a utilisé le client.
      if (req.headers['x-forwarded-proto'] === 'http') {
        res.status(426).json({ code: 'https_required' });
        return;
      }
    }
    next();
  };
}

/**
 * Sites web autorisés à appeler l'API depuis un navigateur. L'app iPhone/Android n'envoie pas
 * d'en-tête Origin et n'est pas concernée. En développement, tout est permis ; en production,
 * seule la liste CORS_ORIGINS l'est (vide = aucun site web).
 */
export function corsOrigins(e: Pick<Env, 'NODE_ENV' | 'CORS_ORIGINS'>): true | string[] {
  if (e.NODE_ENV !== 'production') return true;
  return list(e.CORS_ORIGINS ?? '');
}

/** Limite globale par IP, en mémoire (une instance), en plus des limites fines déjà posées sur l'authentification. */
export class IpRateLimit {
  private hits = new Map<string, { count: number; resetAt: number }>();
  private readonly log = new Logger('Security');
  constructor(private readonly max: number, private readonly windowMs: number) {}

  /** true = la requête passe. */
  allow(key: string, now = Date.now()): { ok: true } | { ok: false; retryAfter: number } {
    const h = this.hits.get(key);
    if (!h || h.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      if (this.hits.size > 50_000) for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
      return { ok: true };
    }
    h.count += 1;
    if (h.count > this.max) {
      // Une seule ligne de journal par fenêtre, pour repérer l'abus sans noyer les logs.
      if (h.count === this.max + 1) this.log.warn({ event: 'rate_limited', key: key.replace(/\d+$/, 'x') });
      return { ok: false, retryAfter: Math.ceil((h.resetAt - now) / 1000) };
    }
    return { ok: true };
  }

  middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (req.path === '/health') return next();
      const r = this.allow(req.ip ?? 'unknown');
      if (r.ok) return next();
      res.setHeader('Retry-After', String(r.retryAfter));
      res.status(429).json({ code: 'rate_limited', retryAfter: r.retryAfter });
    };
  }
}
