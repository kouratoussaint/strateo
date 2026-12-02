# ADR-0041 — Pages Audits et Conseils : tous les espaces, conseils du dernier audit terminé de chaque espace actif

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : phase 10. La navigation de `05-ux-design.md` prévoit **Accueil, Audits, Conseils, Outils, Profil** (entreprise, créateur) et **Accueil, Clients, Audits, Conseils, Profil** (SMM, agence ; outils accessibles depuis l'accueil). Jusqu'ici, les audits et leurs recommandations n'étaient visibles que depuis la fiche de chaque espace. Règles : aucune statistique inventée, aucune fonction future visible, conseils justifiés par des preuves.

## Décision

1. **Audits** : liste des audits de tous les espaces accessibles (RLS), du plus récent au plus ancien, **200 au plus** (l'historique complet reste sur la fiche de l'espace) ; filtres par espace et par type ; score affiché seulement s'il est publié (« Score non publié » sinon, jamais 0), mention « Score partiel » ; audits en attente d'envoi sur l'appareil affichés. Lancement d'un audit direct s'il n'y a qu'un espace actif, après le choix de l'espace sinon ; aucun espace actif : invitation à ajouter un client.
2. **Conseils** : recommandations du **dernier audit terminé** (`completed` ou `partial`, le plus récent par date de fin) **de chaque espace actif**. Les conseils d'un audit plus ancien sont remplacés par ceux du suivant ; un espace archivé n'en propose plus. Tri par niveau de priorité puis priorité calculée (même ordre que la page de résultats) ; filtres cumulables par espace, priorité, effort et état (pas encore dans un plan, retenues, réalisées, écartées). Chaque conseil renvoie à l'audit qui le justifie ; la transformation en tâches reste dans le plan d'action de l'audit.
3. **Deux lectures** : la liste des audits, puis les recommandations des seuls audits retenus (`in (audit_id)`), sans charger les critères ni les preuves de chaque audit.
4. **Hors connexion** : ces deux lectures font partie des données relues sans réseau (ADR-0031) ; elles sont rechargées après un enregistrement, une suppression, une synchronisation ou un plan d'action.

## Conséquences

- Composants communs avec la fiche d'espace et la page de résultats (lien d'audit, recommandation) : un seul rendu à tester.
- Mêmes règles en TypeScript et en Dart (sélection du dernier audit, filtres), mêmes parcours testés ; sur Android, l'onglet Audits reste actif sur le résultat d'un audit et les deux écrans sont vérifiés avec un texte agrandi à 200 % (un libellé de chargement qui débordait passe désormais à la ligne).
- Limite assumée : au-delà de 200 audits, les plus anciens ne figurent que sur la fiche de leur espace.
