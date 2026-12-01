# ADR-0007 — Parité des moteurs Dart et TypeScript

**Statut** : Acceptée · 2026-12-01

## Contexte
Le score est calculé hors connexion sur Android (Dart), sur le Web (TS) et recalculé par le serveur (TS/Deno). Une divergence produirait des scores différents pour le même audit.

## Décision
- Fixtures partagées dans `tests/fixtures/score/` (fixtures du kit + fixtures au niveau critère), lues par les deux suites de tests.
- Corpus de parité généré par le moteur TS avec un générateur pseudo-aléatoire à graine fixe (`parity-corpus.json`) ; le test Dart doit reproduire chaque résultat à 1e-9 près.
- La CI régénère le corpus et échoue s'il diffère de la version commitée.
- Aucun arrondi dans les moteurs ; l'arrondi est une responsabilité d'affichage.
