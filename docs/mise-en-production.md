# Mise en production de ZIV : ce qui reste à brancher

Liste complète et priorisée : https://claude.ai/artifact/29FkqgRayB4KMhdE5hGhyq (3 décembre 2026).
Ce fichier garde les étapes qui demandent un compte, un paiement ou une action dans un tableau de bord.

## 1. Appliquer la migration du 3 décembre
`supabase/migrations/20261203120000_ziv_lancement.sql` (fil « Backend et déploiement ZIV ») :
- profils de démonstration cachés aux membres (interrupteur dans Moi › Administration, les admins les voient toujours) ;
- gratuit : seulement des profils compatibles dans les deux sens, Live compris ; « Je recherche » modifiable par tous ;
- alerte à chaque signalement (déclencheur `reports_alert`, extension `pg_net`).

Puis déployer la fonction `supabase/functions/report-alert` **sans vérification JWT** (`verify_jwt = false`).

## 2. Alertes de signalement sur Telegram (Avishay)
1. Dans Telegram, écrire à @BotFather, `/newbot`, garder le jeton.
2. Écrire un message au bot, puis ouvrir `https://api.telegram.org/bot<JETON>/getUpdates` pour lire le `chat.id`.
3. Supabase › Edge Functions › Secrets : `TELEGRAM_BOT_TOKEN` et `TELEGRAM_CHAT_ID`.
Sans ces deux secrets, rien n'est envoyé et rien ne casse. Le message ne contient ni nom ni texte du signalement.

## 3. E-mails (Avishay : compte et domaine)
Le service d'e-mails intégré à Supabase n'envoie que quelques messages par heure. Aujourd'hui la fonction `signup`
crée donc les comptes déjà confirmés.
1. Acheter le domaine de ZIV, créer un compte Resend, y vérifier le domaine (3 enregistrements DNS).
2. Supabase › Authentication › SMTP Settings : hôte `smtp.resend.com`, port 465, utilisateur `resend`, mot de passe = clé API Resend, expéditeur `bonjour@<domaine>`.
3. Ensuite seulement : rétablir la confirmation par e-mail dans `supabase/functions/signup`.

## 4. Base en production (Avishay : paiement)
- Formule Supabase Pro (environ 25 $ par mois) : sauvegardes quotidiennes et pas de mise en veille.
- Réglages Auth restants de l'audit sécurité (`docs/securite.md`).
- Comptes de test : les lister, puis supprimer ceux qu'Avishay désigne (jamais en masse sans liste validée) :
  ```sql
  select m.id, m.first_name, u.email, m.created_at from public.members m join auth.users u on u.id::text = m.id
  where not m.is_demo order by m.created_at;
  ```

## 5. Pages publiques
Confidentialité, conditions, règles et sécurité sont déjà lisibles sans compte : `/legal/privacy`, `/legal/terms`,
`/legal/rules`, `/legal/safety`. Pour l'App Store, il faudra les servir sur le domaine de ZIV et retirer le `noindex`
de ces pages. Les textes restent à faire valider (voir bilan du 2 décembre).
