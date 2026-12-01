# Fixtures du Stratéo Score

Lues par les tests TypeScript (`packages/score-engine/ts/test`) **et** Dart (`packages/score-engine/dart/test`). Toute valeur attendue est calculée à la main à partir de `docs/specifications/04-score.md` et d'ADR-0005 ; elle ne doit jamais être recopiée depuis la sortie du moteur.

| Fichier | Contenu |
|---|---|
| `kit-dimension-fixtures.json` | 4 cas d'origine du kit (niveau dimension, poids généraux). |
| `engine-fixtures.json` | Cas au niveau critère (`score`), affichage (`display`), comparaison (`comparison`). |
| `parity-corpus.json` | Corpus pseudo-aléatoire généré par le moteur TS (`pnpm parity:generate`) ; le moteur Dart doit le reproduire. Fichier généré : ne pas éditer. |

## Construction des entrées d'un cas `score`

Pour chaque critère du référentiel, dans l'ordre : spécification = `criteria[id]` sinon `dimensions[dim]` sinon `default`. Si la spécification vaut `null` (ou si `default` est `null` sans surcharge), le critère est **omis** des entrées (donc N/D). Sinon :
- `status` est repris tel quel ;
- `score` : valeur de la clé si présente (y compris `null`), sinon `null` ;
- `evidence` : liste de la clé si présente, sinon `[{"source":"export"}]` pour un critère `evaluated` et `[]` sinon ; identifiants générés `<critère>-e<index>` ;
- `methodCoefficient` : repris s'il est présent.

Les `extraInputs` sont ajoutées telles quelles à la fin. Comparaison numérique à 1e-9 près.
