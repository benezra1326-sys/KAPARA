# Tester ZIV sur un téléphone

## 1. Tout de suite : la version web de démo
Ouvrir le lien de démo dans Safari ou Chrome sur le téléphone. C'est l'app réelle compilée pour le web, en mode démonstration (profils fictifs, rien n'est envoyé). Les appels Live y sont simulés.

Sur iPhone, pour l'avoir comme une app : ouvrir le lien dans **Safari**, bouton Partager → « Sur l'écran d'accueil ». L'icône lance la démo en plein écran, sans barre d'adresse.

La démo est déployée par Vercel à chaque fusion sur `main` (réglages dans `vercel.json` à la racine : build Expo web avec `EXPO_PUBLIC_DEMO=1`). Mise en place, une seule fois : importer le dépôt sur https://vercel.com/new/import?s=https://github.com/benezra1326-sys/KAPARA et cliquer « Deploy » sans rien changer.

## 2. L'app native sur iPhone, sans compte : Expo Go
Lien : **https://ziv-iphone.vercel.app** (dans Safari sur l'iPhone).
1. Installer **Expo Go** (gratuit, App Store).
2. Ouvrir le lien dans Safari et toucher « Ouvrir ZIV dans Expo Go » (ou directement `exps://ziv-iphone.vercel.app/app`).

C'est la vraie app native (React Native, pas le site web), branchée sur Supabase comme la démo web. Limites d'Expo Go : les appels vidéo réels (LiveKit) restent en mode démo, la connexion Google demande que `exps://ziv-iphone.vercel.app/--/onboarding` soit dans Supabase › Authentication › URL Configuration › Redirect URLs (l'e-mail marche sans rien régler), pas de notifications push.

Comment c'est publié (aucun ordinateur allumé, aucun compte Expo) : Expo Go ouvre toute adresse qui répond avec un manifeste Expo.
1. Dans `apps/mobile`, avec les mêmes variables que la démo web (`EXPO_PUBLIC_BACKEND=test`, `EXPO_PUBLIC_APP_ENV=preview`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`, voir `vercel.json`) :
   `npx expo export --platform ios --no-bytecode --output-dir /tmp/ziv-ios`
2. `node scripts/native-preview.mjs --export /tmp/ziv-ios --out native-preview --host ziv-iphone.vercel.app` puis committer `native-preview/files` (`git add -f`, dossier ignoré) et pousser.
3. Relancer le script avec `--cdn https://cdn.jsdelivr.net/gh/benezra1326-sys/<dépôt>@<ce commit>/apps/mobile/native-preview/files` : il écrit `native-preview/site/` (manifeste, page d'accueil, `vercel.json`).
4. Déployer `native-preview/site/` sur le projet Vercel `ziv-app` (production), puis retirer `native-preview/files` dans un commit suivant. Fusionner la PR en « merge commit » pour que le commit d'export reste dans l'historique (jsDelivr le sert à partir de là).

## 3. L'app native complète via EAS (TestFlight)
Pour les appels Live réels (modules natifs LiveKit/WebRTC), les notifications et la publication, il faut un build.

Une seule fois :
1. Créer un compte gratuit sur https://expo.dev.
2. Dans expo.dev → Account settings → Access tokens, créer un jeton.
3. Sur GitHub → le dépôt de l’app → Settings → Secrets and variables → Actions → New repository secret : nom `EXPO_TOKEN`, valeur = le jeton.

Ensuite : GitHub → Actions → « Build mobile (EAS) » → Run workflow.
- `preview` + `android` : un fichier APK installable directement sur Android (lien envoyé par expo.dev).
- `development` : build de développement (rechargement à chaud).
- iPhone : nécessite un compte Apple Developer (99 $/an). Ensuite `ios` + `preview` produit un build installable sur les iPhone enregistrés (EAS demande l'identifiant Apple au premier build), ou `production` + envoi sur TestFlight (`eas submit -p ios`) pour l'installer via l'app TestFlight. Expo Go ne suffit pas (modules natifs des appels Live).

Au premier build, EAS associe le projet à votre compte (`extra.eas.projectId`).

## Publication actuelle de la démo (sans lien Git)
Tant que l'app Vercel n'a pas accès au dépôt, la démo est publiée ainsi :
1. `EXPO_PUBLIC_DEMO=1 npx expo export --platform web` (dans `apps/mobile`), puis pousser le dossier exporté sur la branche `demo-web` (historique d'un seul commit).
2. Projet Vercel `motek-demo` (ancien nom technique) : un `index.html` + un `vercel.json` qui renvoie `/_expo/*`, `/assets/*` et l'icône vers jsDelivr (`cdn.jsdelivr.net/gh/benezra1326-sys/KAPARA@<commit demo-web>`), le reste vers `index.html`.
Lien : https://ziv-demo.vercel.app (les anciennes adresses motek-demo.vercel.app et kapara-demo.vercel.app servent la même chose ou une version antérieure).
