# ZIV sur TestFlight puis l'App Store

Tout ce qui se fait sans compte est prêt dans le dépôt : identifiant `app.ziv.mobile`, icône et écran de
lancement (logo « Éclat »), connexion Apple, manifeste de confidentialité, chiffrement déclaré (aucun dossier
d'export à chaque envoi), profil EAS `testflight`, envoi automatique sur TestFlight depuis GitHub Actions.
Fiche App Store : [fiche.md](fiche.md). Étiquettes de confidentialité : [confidentialite.md](confidentialite.md).
Captures 6,9 pouces (1320 × 2868, à envoyer telles quelles dans App Store Connect) : `captures/`. Elles viennent de la démo et portent la mention « démonstration » : les refaire depuis un vrai compte avant la publication publique.

## Ce qu'Avishay fait une seule fois (environ 30 minutes, sur iPhone ou ordinateur)
1. **Compte Apple Developer** (99 $/an) : https://developer.apple.com/programs/enroll/ (app « Apple Developer »
   sur iPhone, l'inscription se fait dedans). Validation par Apple : de quelques heures à 2 jours.
2. **Créer l'app dans App Store Connect** : https://appstoreconnect.apple.com › Apps › « + » › Nouvelle app.
   Plateforme iOS, nom **ZIV** (ou « ZIV : rencontres » si ZIV est pris), langue principale Français,
   identifiant de lot **app.ziv.mobile** (le créer s'il n'apparaît pas : Certificates, Identifiers & Profiles ›
   Identifiers › « + » › App IDs, cocher **Sign In with Apple**), SKU `ziv-ios`.
3. **Clé API App Store Connect** : Utilisateurs et accès › Intégrations › Clés de l'API App Store Connect ›
   « + », accès **Admin**. Télécharger le fichier `.p8` (une seule fois possible), noter l'**ID de clé** et
   l'**ID de l'émetteur**. L'**ID d'équipe** (10 caractères) est sur https://developer.apple.com/account › Membership.
4. **Compte Expo** gratuit : https://expo.dev/signup. Créer un projet nommé **ziv** (Projects › Create), noter son
   **ID**. Puis Account settings › Access tokens › créer un jeton.
5. **GitHub** › dépôt › Settings › Secrets and variables › Actions :
   - secrets : `EXPO_TOKEN` (jeton Expo), `ASC_API_KEY_P8` (tout le contenu du fichier .p8), `ASC_KEY_ID`,
     `ASC_ISSUER_ID`, `APPLE_TEAM_ID` ;
   - onglet Variables : `EAS_PROJECT_ID` (ID du projet Expo).
6. **Supabase** › Authentication › Providers › **Apple** : activer, « Client IDs » = `app.ziv.mobile`
   (aucune clé secrète n'est nécessaire pour la connexion depuis l'app iPhone). Et dans URL Configuration ›
   Redirect URLs, ajouter `ziv://onboarding` (Google depuis l'app installée).

Claude fait ensuite tout le reste : GitHub › Actions › « Build mobile (EAS) » › profil `testflight`, plateforme
`ios`. Le build part sur les serveurs Expo (environ 20 minutes) et arrive tout seul dans TestFlight. Avishay
installe l'app **TestFlight** sur son iPhone et reçoit ZIV comme testeur interne (aucune relecture Apple pour
les testeurs internes, jusqu'à 100 personnes de l'équipe ; jusqu'à 10 000 testeurs externes après une courte
relecture).

## Avant la publication publique sur l'App Store
- **Achats intégrés** : Apple impose ses abonnements pour Plus, Cercle et les roses. Créer les produits dans
  App Store Connect (liste dans [fiche.md](fiche.md)), les brancher via RevenueCat (gratuit jusqu'à 2 500 $/mois de
  revenus) et la vérification serveur décrite dans `docs/premium.md`. Aujourd'hui l'achat est simulé et annoncé
  comme tel : acceptable sur TestFlight, refusé à la relecture App Store.
- **Base de production** : le build `testflight` utilise la base Supabase actuelle (celle de la démo web). Le profil
  `production` exige aujourd'hui l'API ZIV (`docs/environnements.md`) : décider si Supabase devient la base de
  production (Supabase Pro) ou si l'API est déployée.
- **Pages publiques** sur le domaine de ZIV : confidentialité et assistance (URL obligatoires dans la fiche),
  adresse e-mail d'assistance réelle (aujourd'hui `support@example.invalid` dans `packages/config/src/brand.json`).
- **Compte de démonstration** pour la relecture Apple (e-mail + mot de passe, profil complet), à donner dans
  « Informations pour la relecture ».
- Appels Live réels : clés LiveKit (sans elles, les appels restent en démonstration annoncée).
