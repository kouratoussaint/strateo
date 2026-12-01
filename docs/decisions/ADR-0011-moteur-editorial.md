# ADR-0011 — Moteur éditorial (editorial-engine)

**Statut** : Acceptée · 2026-12-01

## Contexte
Les critères « algorithmiques » et « hybrides » liés aux textes (contacts, liens, horaires, appels à l'action, hashtags, mots-clés, promotions, transparence) doivent être évalués sans IA, de façon identique hors connexion (Dart) et sur le Web/serveur (TypeScript). Les textes importés sont des données non fiables.

## Décision
1. **Signaux, pas de notes** : le moteur renvoie des comptages et des signaux (présence de numéros, liens, horaires, catégories d'appels à l'action, prix, remises…). La conversion en note de critère relève de l'évaluateur (phase 8e). Un signal absent prouve seulement son absence **dans le texte analysé**.
2. **Lexique unique** : `frameworks/editorial-lexicon.json` (validé par schéma) est la seule source des expressions (9 catégories d'appels à l'action, promotions, confiance, paiement/livraison, horaires, localisation) et de la table de normalisation. `scripts/generate-lexicon.mjs` produit `lexicon.g.ts` et `lexicon.g.dart` ; la CI vérifie qu'ils sont à jour.
3. **Normalisation** : minuscules puis table explicite (accents français, ligatures, apostrophes, tirets, espaces insécables). Pas de normalisation Unicode NFC/NFD (absente du cœur de Dart) ni de `trim` (définitions différentes entre Dart et JavaScript) : blancs traités par expressions régulières.
4. **Expressions régulières communes** : mêmes motifs en mode Unicode dans les deux langages (moteur irregexp dans les deux cas), frontières de mots explicites `(?<![\p{L}\p{N}])…(?![\p{L}\p{N}])`, alternances bornées. Garde-fous : 20 000 unités par texte, 200 mots-clés, 2 000 textes ; test de non-dégénérescence sur textes maximaux.
5. **Téléphones** : indicatif `+`/`00` suivi de 8 à 13 chiffres, ou 4 paires de chiffres avec un séparateur **constant** (évite de confondre une date `01.12.2026`). Normalisés en chiffres, `+` conservé.
6. **Mots-clés** : insensibles à la casse et aux accents, pluriel en « s »/« x » toléré ; couverture = mots-clés trouvés ÷ fournis.
7. **Ensembles de textes** : parts calculées sur les textes non vides ; doublons = texte identique après normalisation à un texte précédent.

## Limites connues
Pas de correcteur orthographique ni de lisibilité syllabique (critères hybrides restant N/D sans saisie ou IA) ; abréviations (« M. ») comptées comme fins de phrase ; émojis comptés par point de code pictographique (une famille compte plusieurs émojis).
