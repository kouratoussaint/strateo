# ADR-0048 — Recherche d'un profil par son nom et audit automatique, par les API officielles (YouTube d'abord)

- Statut : Acceptée (serveur, Web et Android)
- Date : 2026-12-02
- Contexte : le propriétaire juge la saisie trop complexe (2026-12-02) : « indiquer le profil, le type de réseau, et ça audite », puis « indiquer le nom de profil, faire une recherche, choisir parmi les résultats et faire l'audit ». Règles du projet : pas de mot de passe de réseau social, URL consultée seulement si l'accès est autorisé, offres gratuites, données externes non fiables. Lire les pages publiques à la place des API (« aspiration ») est exclu (conditions des réseaux, fragilité).

## Ce que permettent les accès officiels (vérifié le 2026-12-02)

| Réseau | Recherche par nom | Lecture d'un compte tiers | Condition |
| --- | --- | --- | --- |
| YouTube | oui (`search.list`, 100 recherches par jour pour l'application) | oui (profil, statistiques, vidéos publiques) | clé d'API Google gratuite |
| Facebook (pages) | oui (`pages/search`) | données publiques des pages | application Meta validée (« Page Public Metadata/Content Access ») |
| Instagram | non : nom exact seulement (`business_discovery`) | comptes professionnels seulement | application Meta et compte Instagram professionnel connecté |
| TikTok | non | non : compte de la personne connectée seulement | accord de la personne (Login Kit) |

## Décision

1. **Edge Function `social-search`** (compte Stratéo connecté requis) : deux actions, `search` (texte libre, `@nom` ou adresse de chaîne) et `read` (profil et vidéos d'une période). YouTube d'abord ; les autres réseaux suivront avec leurs conditions (application Meta, validation).
2. **Clé côté serveur seulement** (`YOUTUBE_API_KEY`, secret des Edge Functions saisi dans le tableau de bord) ; jamais dans le dépôt ni les applications. Sans clé : service « indisponible », expliqué.
3. **Quotas quotidiens atomiques** (`connector_quotas`, `consume_connector_quota`, serveur seulement), consommés avant tout appel à Google : recherche par texte 20 par personne et 90 au total (Google en accorde 100) ; nom exact, adresse ou lecture d'une chaîne 40 par personne et 800 au total. Quota épuisé : refus explicite, jamais de bascule payante.
4. **Données externes non fiables** : textes nettoyés (contrôles, caractères d'orientation retirés) et bornés ; nombres acceptés seulement sous forme d'entiers ; valeur masquée ou absente = `null` (N/D), jamais 0 ; aucune donnée de réseau conservée par la fonction. Lecture des vidéos par la liste des mises en ligne (4 pages de 50 au plus, 200 vidéos), « complète » seulement si le début de la période est atteint.
5. **Dans l'audit** (écrans, suite du lot) : la personne choisit un résultat ; les données lues pré-remplissent la saisie (source « API », fiabilité 1 selon `04-score.md`) ; elle vérifie avant l'analyse ; une donnée modifiée à la main redevient « saisie ».

## Conséquences

- Tests : 20 tests (saisie, nettoyage, recherche, lecture paginée, erreurs de Google, quotas, statuts) sur un faux YouTube ; 9 tests pgTAP (quotas réservés au serveur, limites par personne et au total).
- Déploiement manuel par le workflow `functions-deploy` (types et tests d'abord). À faire par le propriétaire : créer la clé (projet Google gratuit, YouTube Data API v3, clé limitée à cette API) et l'ajouter aux secrets des Edge Functions.
- Le jour des quotas Stratéo est le jour UTC ; celui de Google change à minuit, heure du Pacifique : la réserve de 10 recherches couvre l'écart.
- Écrans (Web et Android, à parité) : étape 1 « Audit automatique : trouver le profil » (nom, @nom ou adresse ; résultats avec abonnés ou « abonnés masqués » et nombre de vidéos ; « Auditer ce profil »), puis vérification avec un résumé de ce qui a été lu. Abonnés repris seulement si la période va jusqu'à la lecture (sinon N/D) ; « J'aime » masqués N/D ; vues non assimilées à la portée ; date et heure des vidéos dans le fuseau de l'espace. Réponses du serveur revérifiées par les applications. Aide et confidentialité mises à jour.
