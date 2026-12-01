# Moteur éditorial (editorial-engine)

Analyse textuelle déterministe (ADR-0011), en deux langages à parité (ADR-0007) :

- `ts/` — paquet `@strateo/editorial-engine`
- `dart/` — paquet `strateo_editorial_engine`

| Fonction | Rôle |
|---|---|
| `analyzeText(text, { keywords })` | Caractères, mots, phrases, lignes, phrases longues, hashtags, mentions, liens, e-mails, téléphones, émojis, ponctuation, part de capitales, appels à l'action par catégorie, promotions, remises, prix, horaires, signaux de confiance, paiement/livraison, localisation, mots-clés et couverture. |
| `analyzeTexts(texts, { keywords })` | Moyennes, parts (appel à l'action, hashtags, questions, émojis), doublons, hashtags récurrents, couverture des mots-clés. |

Le lexique (`frameworks/editorial-lexicon.json`) est la source unique : après modification, lancer `node scripts/generate-lexicon.mjs`.

Tests : `tests/fixtures/editorial/cases.json` (valeurs établies à la main) et corpus de parité (`pnpm parity:generate`).
