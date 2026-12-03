# Étiquettes de confidentialité App Store (App Privacy)

À reporter dans App Store Connect › App Privacy. Même liste que le manifeste de confidentialité de l'app
(`apps/mobile/app.config.ts`, `ios.privacyManifests`).

**Suivi (tracking)** : Non. ZIV ne partage aucune donnée avec des réseaux publicitaires ou des courtiers en données,
et n'a pas de SDK publicitaire ni d'analytique tiers.

**Données liées à l'identité du membre**, toutes utilisées pour le **fonctionnement de l'app** uniquement :
| Catégorie Apple | Donnée ZIV |
|---|---|
| Coordonnées › Nom | prénom affiché sur le profil |
| Coordonnées › Adresse e-mail | connexion (e-mail, Google, Apple) |
| Coordonnées › Numéro de téléphone | connexion par SMS, si choisie |
| Contenu utilisateur › Photos ou vidéos | photos de profil, selfie de vérification (supprimé après décision) |
| Contenu utilisateur › Autre contenu | réponses du profil, messages, signalements |
| Informations sensibles | pratique religieuse et critères de vie juive (privés par défaut, consentement explicite) |
| Localisation › Approximative | ville et « Croisés » (jamais la position précise ni en arrière-plan) |
| Identifiants › Identifiant utilisateur | identifiant de compte |
| Achats › Historique d'achats | abonnement en cours (quand les achats Apple seront branchés) |

**Non collecté** : position précise, contacts, historique de navigation, données de santé, données financières,
diagnostics et données d'utilisation (pas d'outil d'analytique pour l'instant ; à mettre à jour si on en ajoute un).
