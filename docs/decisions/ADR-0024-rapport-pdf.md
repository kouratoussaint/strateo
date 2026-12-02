# ADR-0024 — Rapport PDF généré sur l'appareil

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : spécification MVP « rapport PDF » (01-produit : logo, date/période, limites ; 02-architecture : pdf-lib côté Web, PDF/Printing côté Android, « rapport généré à la demande » ; 07-recette : PDF < 5 s).

## Décision

1. **Génération à la demande, sur l'appareil.** Aucune donnée n'est envoyée à un service tiers ni stockée côté serveur : le rapport est construit à partir de l'audit enregistré, de son plan d'action et de la fiche de l'espace déjà chargés. (La table `audit_reports` reste disponible pour un historique des rapports partagés, plus tard.)
2. **Contenu = modèle pur, mise en page séparée.** `buildReport` produit un modèle (en-tête, synthèse, recommandations, plan, critères, sources/méthode/limites) uniquement à partir des valeurs enregistrées : score et couverture formatés par le moteur (`formatScoreFr`, sans arrondi en amont), **N/D jamais remplacé par 0**, comptes réels (« 1 sur 2 critères »), aucune statistique ajoutée. Les limites rappellent que l'analyse ne juge ni l'apparence ni la personnalité et ne garantit pas de résultats.
3. **Web : pdf-lib 1.17.1 + @pdf-lib/fontkit 1.1.1 (MIT)**, chargés seulement au clic (`import()` dynamique) : morceau de 1,1 Mo (510 Ko compressés) téléchargé une fois puis mis en cache par le navigateur ; l'application initiale n'est pas alourdie. **Android : packages `pdf` et `printing` (Apache-2.0)**, mêmes contenus.
4. **Polices** : instances statiques d'Inter 400 et 600 tirées de la police variable déjà embarquée, sous-ensemble latin (français, langues ouest-africaines en alphabet latin), produites par `scripts/pdf/generer_polices_pdf.py` (fontTools, résultat déterministe) ; **fichiers identiques sur le Web et Android** (vérifié par test), licence OFL jointe. Les caractères non dessinables (émojis, autres écritures) deviennent « □ » plutôt que de disparaître.
5. **Logo** : symbole validé, rendu PNG par le script des icônes (non retouché), suivi du nom « Stratéo » en texte, comme l'en-tête de l'application. Le logo du client et de l'agence SMM viendra avec le module « kit de marque ».
6. **Mise en page** : A4, numéros « Page n / m », pied de page (espace, date de génération dans le fuseau de l'espace), métadonnées (titre, langue fr-FR, dates). Le texte est du vrai texte (sélectionnable, lisible par les lecteurs d'écran qui extraient le texte) ; pdf-lib ne produit pas de PDF balisé (limite connue).
7. **Performance** : la largeur des lignes est calculée par somme des avances de caractères mises en cache (le calcul complet de fontkit à chaque essai de coupure prenait 3,4 s) : **0,4 s pour 4 pages** mesurées dans les tests (objectif < 5 s, vérifié à chaque exécution).

## Vérification

Tests Node : rendu réel puis **extraction du texte par pdfjs-dist** (dépendance de test uniquement, Apache-2.0) — sections, N/D, pagination, métadonnées, remplacement des caractères, taille ; modèle (score publié/partiel/non publiable, comptes, plan, sources dédupliquées, nom de fichier sûr) ; découpage des lignes ; bouton de la page d'audit (succès, échec puis nouvelle tentative, accessibilité).
