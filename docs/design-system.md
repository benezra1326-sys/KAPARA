# Système visuel ZIV « Éclat » (3 décembre 2026)

Choisi par Avishay le 3 décembre 2026 parmi trois pistes (maquettes : https://claude.ai/artifact/FDRUHLkFCfoVSPdcTHF6NE). Remplace « Grenat » (23 novembre). Source unique : `packages/design/src/index.ts`. Aucun écran ne doit écrire une couleur ou une police en dur, sauf les logos des fournisseurs de connexion (Apple, Google, Facebook), l'accueil (dégradé de lumière) et les écrans d'appel, toujours sombres.

## Intention
« Ziv » veut dire éclat, rayonnement en hébreu. La marque est une lumière chaude, celle des bougies de Shabbat : un fond crème, des cartes blanches qui flottent, le grenat pour l'action principale et le like, l'ambre pour la lumière (halos, raisons, « à vous de jouer »). Les photos sont grandes et leur couleur déborde autour de la carte.

Jamais : l'étoile à quatre branches (symbole des assistants IA), les petites capitales espacées, les boîtes roses, les phrases qui expliquent l'écran.

## Couleurs

| Rôle | Éclat (clair, défaut) | Éclat de nuit (sombre) |
| --- | --- | --- |
| Fond | `#FFF6EC` crème | `#1A0D11` lie-de-vin |
| Surface / surface haute | `#FFFFFF` / `#FBEBDA` | `#25141A` / `#311B22` |
| Filet | `#F0DECA` | `#46272F` |
| Texte / secondaire / discret | `#2A1418` / `#5E4342` / `#73585A` | `#FFF1E4` / `#E3CBBF` / `#B89A90` |
| Action principale (fond) | grenat `#8C1D3C` | grenat éclairci `#A8304D` |
| Accent (texte d'action) | grenat `#8C1D3C` | ambre `#F2A65A` |
| Lumière (raisons, mises en avant) | ambre foncé `#A3461C` | ambre `#F2A65A` |
| Teinte de sélection | `#FDE6CC` | `#3A2116` |
| Disponible / erreur | `#1F6B45` / `#B42318` | `#86D3A4` / `#FF8A7A` |

Contrastes mesurés (WCAG 2.1) : texte discret ≥ 5,5:1 sur toutes les surfaces claires et ≥ 6,1:1 sur les sombres ; crème sur grenat 8,3:1 ; crème sur grenat éclairci 6,2:1 ; ambre foncé sur crème 5,7:1.

## Typographie
- Titres, prénoms, réponses des membres : **Gabarito** en demi-gras 600 (titres et intertitres) et 500 (citations, rubriques). Affiné le 3 décembre au soir (« un peu grossier ») : plus de 700/800, titres 34/28 pt, ombres plus douces.
- Textes, boutons, champs : **Instrument Sans** 16 pt (400, 500, 600).
- Rubriques : Gabarito 500, 15 pt, en minuscules (pas de capitales espacées).
- Hébreu : **Heebo** pour les deux rôles, chargée seulement en hébreu ; le composant `Text` fait la substitution.

## Paiement
Les pages Offres et Roses suivent le thème de l'app (crème le jour, lie-de-vin la nuit) : cartes blanches, choix en grenat (ambre la nuit), action principale en pilule grenat. Plus de page « nuit » imposée.

## Composants
- `Button` : pilule 52 pt, libellé 16 pt. `primary`/`accent` grenat avec ombre chaude, `secondary` pilule blanche, `ghost` discret, `onColor`/`onColorGhost` sur le dégradé de l'accueil.
- Cartes : blanches, rayon 24 (32 pour les photos), sans bordure, ombre teintée grenat (`shadow.card`).
- Photo principale de Pour toi : 56 à 60 % de la hauteur, sa propre couleur floutée derrière elle, prénom en Gabarito 40 pt et âge à côté.
- Bouton j'aime sur photo : disque grenat en dégradé, halo ambre (`shadow.glow`). Au like : cœur + anneau de lumière ambre qui s'ouvre, vibration légère.
- Navigation téléphone : pilule sombre flottante, icônes seules (libellés pour les lecteurs d'écran), onglet ouvert sur un disque crème.
- Messages : « Nouveaux liens » en haut, portraits cerclés d'un anneau ambre → grenat.
- États vides : un disque ambre lumineux avec la flamme.
- Icônes maison (`Icon`) : arche pour Pour toi, deux chemins qui se croisent pour Croisés, flamme (`sparkle`) pour les raisons et les présentations.

## Marque
Logo : « ziv » en minuscules Gabarito ExtraBold, le point du i remplacé par une petite lumière ambre. Icône d'app : le mot en crème sur une tuile qui passe de l'ambre au grenat. Tout est généré par `apps/mobile/assets/brand/generate.py` (SVG, PNG, `src/ui/logoPaths.ts` pour l'app). En hébreu, le logo reste en alphabet latin ; l'accueil donne le sens du nom (זיו).

## Honnêteté
- Badge « Profil de démonstration » sur chaque profil fictif.
- Aucun badge « vérifié » sur un profil de démonstration.
- Une fonction simulée le dit à l'endroit où on l'utilise.
