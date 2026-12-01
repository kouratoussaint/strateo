# Moteur Stratéo Score

Implémentation déterministe de `docs/specifications/04-score.md` selon ADR-0005, en deux langages à parité stricte (ADR-0007) :

- `ts/` — paquet `@strateo/score-engine` (Web, Edge Functions Deno)
- `dart/` — paquet `strateo_score_engine` (Android, hors connexion)

Fonctions publiques identiques : `validateInputs`, `computeScore`, `compareAudits`, `scoreLevel`, `coverageLevel`, `evidenceCoefficient`, `formatScoreFr`.

Aucune valeur n'est arrondie par le moteur ; l'affichage utilise `formatScoreFr`, qui ajoute des décimales si l'arrondi entier changerait le niveau.

Tests : fixtures partagées (`tests/fixtures/score/`) + corpus de parité généré par `pnpm parity:generate`.
