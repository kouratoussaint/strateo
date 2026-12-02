# ADR-0040 — Statistiques du compte importées d'un export quotidien : seulement ce qui s'établit exactement

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : ADR-0026 (« À suivre : statistiques du compte importées ») ; les exports des réseaux donnent souvent une série quotidienne (date, abonnés au total, interactions, portée du jour) alors que l'audit attend des valeurs de période (abonnés au début et à la fin, portée et interactions de la période). Règles du projet : ne jamais inventer de statistique ; N/D ≠ 0 ; validation manuelle des extractions.

## Décision

1. **Lecture sur l'appareil** avec les lecteurs CSV/XLSX existants (ADR-0026) ; correspondance des colonnes proposée (date, abonnés au total du jour, interactions du jour ; intitulés français et anglais) et modifiable ; ordre jour/mois déduit et modifiable.
2. **Abonnés au début** : total de la **veille** du début de période s'il figure dans le fichier, sinon total du premier jour (le fondement est affiché) ; **à la fin** : total du dernier jour. Absents ou illisibles : N/D avec la raison.
3. **Interactions de la période** : somme des interactions quotidiennes **seulement si chaque jour de la période** a une valeur lisible ; sinon N/D (« N jour(s) sans valeur lisible : total non calculé ») — aucune somme partielle présentée comme un total.
4. **La portée n'est jamais importée** : la portée quotidienne compte des comptes uniques par jour, qui ne s'additionnent pas en portée de la période ; l'utilisateur saisit celle que la plateforme indique pour la période.
5. Valeur illisible (« 1,234 », « dix ») signalée avec sa ligne et jamais lue comme 0 ; date en double écartée.
6. **Confirmation explicite** avant usage ; source « export » seulement si toutes les valeurs renseignées viennent du fichier ; une valeur gardée de la saisie (la portée, par exemple) rend l'ensemble « saisie », plus prudent (« …, complété à la saisie ») ; une modification après coup aussi (« …, puis modifié à la saisie »). La provenance garde le nom et l'empreinte du fichier.

## Conséquences

- Mêmes règles en TypeScript et en Dart, mêmes cas de test (série complète avec la veille, sans la veille, jour manquant, fin absente, valeurs illisibles, date en double, sources et provenances) ; parcours complets sur les deux plateformes.
- Limite assumée : un export sans la veille donne les abonnés à la fin du premier jour (fondement affiché).
