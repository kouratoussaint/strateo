# ADR-0005 — Interprétation du calcul du Stratéo Score

**Statut** : Acceptée, à calibrer (pilote) · 2026-12-01

## Décision
Implémentation stricte de `docs/specifications/04-score.md`, avec les interprétations suivantes :
1. **Poids de dimension** : poids de la plateforme si connue (`platform_weights`), sinon poids généraux. Dimensions de poids 0 exclues partout.
2. **Score de dimension** D = Σ(note × poids critère évalué) / Σ(poids critères évalués) ; N/D si aucun critère évalué.
3. **Score global** S = Σ(D × poids dimension) / Σ(poids des dimensions dont D existe).
4. **Couverture** au niveau critère avec poids effectif = poids dimension × poids critère / 100 ; N/A exclus du dénominateur, N/D inclus ; couverture N/D si aucun critère applicable.
5. **Publication** : score global publié seulement si couverture ≥ 40 % ; marqué « partiel » si < 80 %.
6. **Niveaux** calculés sur la valeur non arrondie ; affichage avec décimale(s) si l'arrondi entier changerait de niveau, puis troncature.
7. **Fiabilité** : coefficient par critère = min(coefficients des preuves indispensables, coefficient de méthode) ; moyenne pondérée par le poids effectif. Coefficients conventionnels : API 1 ; export 0,95 ; public vérifié 0,90 ; capture 0,80 ; saisie 0,65 ; OCR [0,60–0,90] ; IA qualitative [0,50–0,80]. Ce ne sont pas des probabilités.
8. **Validation des entrées** : critère `evaluated` ⇒ note dans [0 ; 100] et au moins une preuve ; `unavailable`/`not_applicable` ⇒ note nulle. Une entrée invalide est rejetée, jamais corrigée silencieusement.
9. **Comparaison** : même plateforme, même version de référentiel, durées de période à ±10 % (paramétrable), recalcul sur l'intersection des critères évalués des deux audits, signalé.

## Conséquences
Calcul déterministe, reproductible et identique en Dart et TypeScript (ADR-0007). Les seuils restent des propositions jusqu'à la calibration du pilote.
