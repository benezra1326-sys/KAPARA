# Sécurité de ZIV

Audit complet du 2 décembre 2026. Ce document dit ce qui protège l'app aujourd'hui et les règles à suivre pour ne pas l'affaiblir.

## Où sont les protections

| Sujet | Démo web + Supabase (en ligne) | API ZIV (production future) |
| --- | --- | --- |
| Authentification | Supabase Auth (Google, e-mail + mot de passe). Jetons signés, rafraîchis automatiquement. | Code e-mail, Apple, Google vérifiés côté serveur ; jeton 15 min + rafraîchissement à rotation. |
| Mots de passe | Hachés par Supabase (bcrypt), jamais lisibles. Création : 8 caractères minimum, mots de passe trop connus refusés (`supabase/functions/signup`). | Pas de mot de passe (code à usage unique). |
| Base de données | RLS sur toutes les tables ; les profils des autres ne sortent que par des fonctions qui filtrent (blocages, pause, suspendus, discrétion). `anon` ne lit que les formules. | Prisma (requêtes paramétrées) ; les rares requêtes SQL écrites à la main passent les valeurs en `$1, $2…`. |
| Validation serveur | Déclencheurs : âge 18+, champs protégés (vérifié, suspendu, formule), photos uniquement dans notre stockage, tailles bornées (`members_validate`), longueurs des messages, likes, signalements. | Schémas zod sur chaque route (`ZodPipe`). |
| Limites de débit | Messages 30/min et 1 000/jour, likes 150/10 min et 1 000/jour, signalements 10/h et 30/jour, partages 30/h ; inscriptions 10 / 10 min par IP. | 300 requêtes/min par IP (`RATE_LIMIT_PER_MINUTE`) + limites fines sur l'authentification et les envois de photos. |
| Fichiers envoyés | Bucket `photos` : JPEG/PNG/WebP, 5 Mo max, chacun dans son dossier. | Type déclaré + vérification des premiers octets, taille max, URL signées. |
| Prix et paiements | Formules, quotas, roses et crédits décidés en base, jamais par l'app. Achats « démo » coupables d'un coup : `app_settings.demo_payments = false`. | Aucun paiement en v1. |
| Admin | `is_admin()` = adresse dans `admin_email_hashes` **et** confirmée. Toutes les fonctions `admin_*` le vérifient. | `ModeratorGuard` (`MODERATOR_EMAILS`). |
| HTTPS, en-têtes | Vercel force HTTPS ; `vercel.json` pose HSTS, CSP, anti-iframe, nosniff, Referrer-Policy, Permissions-Policy. | `common/security.ts` : mêmes en-têtes, HTTPS imposé en production (426), `x-powered-by` retiré, corps JSON 100 ko max. |
| Sites autorisés (CORS) | Fonction `signup` : ziv-demo.vercel.app (et l’ancienne adresse de la démo, le temps de la retirer de Vercel), localhost. | `CORS_ORIGINS` (https uniquement, refus au démarrage sinon). |
| CSRF, cookies | Pas de cookie de session : le jeton voyage dans l'en-tête `Authorization`, donc pas de CSRF possible. | Idem (jeton dans le trousseau du téléphone). |
| Surveillance | Refus journalisés (`ziv_security` dans les logs Postgres). `security_scan()` toutes les 15 min écrit dans `security_events` (rafales de messages/likes, membre signalé par 3 personnes, rafale d'inscriptions…). Lecture : `admin_security_events()`. | Journal pino ; ligne `rate_limited` par IP abusive. |
| Secrets | Seule la clé « publishable » Supabase est dans le code : elle est faite pour être publique (la RLS protège). Aucun secret dans l'historique Git (scan du 02/12/2026). | `.env` jamais commité ; démarrage refusé en production si un secret manque ou est faible. |

## Règles pour les prochains changements

1. Toute nouvelle table : `enable row level security`, policies explicites, et pas de droit pour `anon` sauf besoin réel.
2. Toute fonction `security definer` : `set search_path = ''`, vérifier `auth.uid()` (et `is_admin()` pour l'admin), `revoke execute ... from public, anon`.
3. Ce qui coûte (formule, roses, crédits, appels, quotas) se décide dans une fonction SQL, jamais dans l'app.
4. Aucun secret (`service_role`, clés Stripe, Twilio, Resend…) dans le dépôt : il est public (la démo est servie depuis jsDelivr).
5. Nouveau domaine externe dans l'app web : l'ajouter à la CSP de `vercel.json`.

## Réglages qui se font dans le tableau de bord Supabase

Ils ne sont pas accessibles par SQL : Authentication > Providers > Email (longueur minimale du mot de passe à 8, protection contre les mots de passe fuités, durée de validité des liens à 1 h ou moins), et Authentication > Rate Limits.
