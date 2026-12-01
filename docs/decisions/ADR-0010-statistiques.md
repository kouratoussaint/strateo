# ADR-0010 — Moteur de statistiques (analytics-engine)

**Statut** : Acceptée · 2026-12-01

## Contexte
`docs/specifications/04-score.md` (« Statistiques ») fixe quatre formules — taux par portée, taux par abonnés (ratio cumulé), croissance, fréquence — et impose : dénominateur nul ou manquant ⇒ N/D, pas d'addition de portées uniques, pas de double comptage, toujours période, source, définition et unité. Les imports réels (captures, CSV partiels) sont souvent incomplets.

## Décision
1. **N/D motivé** : chaque mesure porte `value` (non arrondie) ou `reason` (`missing_value`, `zero_denominator`, `no_posts`, `insufficient_posts`, `missing_component`, `incomplete_post_list`, `non_comparable_period`) et une définition affichable. Une valeur N/D n'est jamais 0.
2. **Liste complète ou échantillon** : `postsComplete` vaut `false` par défaut. Sur un échantillon, les mesures de volume et de rythme (nombre, fréquence, semaines actives, plus long silence, ancienneté de la dernière publication, variation des intervalles, total d'interactions) sont N/D ; les moyennes par publication restent calculées.
3. **Interactions** : somme explicite des composantes retenues (par défaut réactions, commentaires, partages, enregistrements ; sous-ensemble paramétrable selon la plateforme). Une composante manquante rend la publication incomplète, et toute mesure qui l'agrège N/D : aucune composante n'est remplacée par 0.
4. **Portée** : jamais additionnée entre publications ni entre périodes. Le taux par portée du compte utilise la portée unique fournie par la source ; la moyenne des taux par publication est une mesure distincte, nommée comme telle.
5. **Taux par abonnés** : interactions de la période ÷ abonnés **en fin de période** × 100, présenté comme ratio cumulé.
6. **Temps** : horodatages UTC en millisecondes, décalage horaire **fixe** de l'espace (−720 à +840 min, 0 par défaut pour le Burkina Faso). Calendrier en arithmétique entière (algorithme *days_from_civil*), aucune bibliothèque de dates : résultats identiques en Dart et TypeScript. Les fuseaux à heure d'été ne sont pas gérés (limite documentée).
7. **Régularité** : plus long silence = plus longue suite de jours sans publication, bords compris ; variation = écart type ÷ moyenne des intervalles (≥ 3 publications) ; diversité des formats = indice de Simpson (pas de logarithme, pour la parité bit à bit).
8. **Comparaison de périodes** : croissance des interactions seulement si les durées diffèrent de 10 % au plus (même tolérance que la comparaison d'audits, ADR-0005).
9. **Validation** : entrées malformées (date impossible, période inversée, valeur négative, doublon d'identifiant, format inconnu, horodatage non entier) rejetées par `AnalyticsInputError`, jamais corrigées.

## Conséquences
- Fixtures calculées par un oracle Python indépendant (`tests/fixtures/analytics/cases.json`) et corpus de parité TS → Dart (`parity-corpus.json`, 240 cas).
- Aucun seuil de « bon » taux n'est fixé ici : la conversion en note de critère relève de l'évaluateur (phase 8e) et ne doit pas inventer de référence.
