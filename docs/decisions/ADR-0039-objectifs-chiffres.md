# ADR-0039 — Objectifs chiffrés dans la saisie de l'audit : « non renseigné » distinct de « aucun objectif »

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : le moteur d'audit accepte des objectifs déclarés (`ObjectivesData` : publications par semaine, taux d'engagement visés sur la portée ou sur les abonnés) qui alimentent ENGAGEMENT_001 (« taux mesuré rapporté à l'objectif déclaré ; sans objectif : N/D, aucun repère de marché inventé »), REGULARITY_001 (fréquence rapportée à l'objectif) et REGULARITY_010 (objectifs définis : 100 ; aucun : 0). La saisie ne les proposait pas : ces critères restaient toujours N/D. Les objectifs de la fiche d'espace (texte libre, ADR-0020) ne sont pas exploitables tels quels par le moteur. Règle du projet : N/D ≠ 0.

## Décision

1. Section **« Objectifs chiffrés »** pour les types dont le périmètre comprend la régularité ou l'engagement (complet, performances, prospect) : publications par semaine visées, taux d'engagement visé sur la portée (%), sur les abonnés (%). Facultative.
2. **Trois états** : champ vide = **non renseigné** (aucune donnée transmise : critères N/D) ; valeur = objectif déclaré ; case « **Aucun objectif chiffré n'est défini pour ce compte** » = constat transmis comme tel (REGULARITY_010 noté 0, ENGAGEMENT_001 et REGULARITY_001 N/D). Une saisie vide n'est jamais interprétée comme « aucun objectif ».
3. Contrôles : objectif strictement positif ; 100 publications par semaine au plus ; nombres à la française (« 2,5 »).
4. Source « saisie » ; provenance « Objectifs chiffrés déclarés à la saisie » ou « … : aucun objectif chiffré défini ».

## Conséquences

- Mêmes règles en TypeScript et en Dart ; tests sur les deux plateformes avec le moteur réel (8 publications sur novembre et 3,2 % d'engagement : REGULARITY_001 = 75, ENGAGEMENT_001 = 75, REGULARITY_010 = 100 ; « aucun » : REGULARITY_010 = 0 ; vide : N/D), contrôles, parcours complet (erreur, correction, vérification, enregistrement avec la provenance).
- À suivre : proposer les objectifs chiffrés de la fiche d'espace quand celle-ci aura des objectifs structurés.
