# Moteur de recommandations (recommendation-engine)

Règles structurées et priorité (ADR-0013), en deux langages à parité (ADR-0007) :

- `ts/` — paquet `@strateo/recommendation-engine`
- `dart/` — paquet `strateo_recommendation_engine`

`evaluateRules({ framework, platform, sector, criteria, facts })` renvoie les conseils triés (dérogations, priorité, identifiant), chacun avec action, indicateur de suivi, base (constat, objectif, convention à calibrer…), preuves, priorité 0,4/0,3/0,2/0,1 et conditions satisfaites ; ainsi que les règles écartées faute de preuve.

Sources : `frameworks/recommendation-rules.json` (164 règles) et `frameworks/fact-catalog.json` (70 faits). Après modification : `node scripts/generate-rules.mjs` (moteurs + migration de données).

Tests : chaque règle est déclenchée, non déclenchée et écartée sans preuve (`scripts/scenarios.ts`) ; scénarios établis à la main (`tests/fixtures/recommendations/cases.json`) ; corpus de parité.
