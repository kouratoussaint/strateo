# ADR-0054 — Audit enregistré lisible : recommandations justes, justifications observées, page resserrée

- Statut : Acceptée (moteurs TS et Dart, base, Web, Android)
- Date : 2026-12-02
- Contexte : en relisant un audit enregistré, le propriétaire a demandé l'analyse de l'affichage (2026-12-02). Constats :
  1. des recommandations « donnée manquante » (« Liste des publications incomplète »…) sortaient alors que la donnée était fournie : la règle ne testait que le statut N/D du critère, qui peut aussi venir d'un objectif non déclaré ;
  2. « Nom différent du kit de marque » en priorité haute : l'audit comparait le nom du profil au **nom de l'espace**, étiquette interne souvent descriptive ;
  3. la justification d'un critère recopiait la **grille de notation** (« Nom absent : 0 ; différent du kit : 50… ») au lieu de ce qui a été observé, et ne disait rien pour un critère N/D ;
  4. des codes internes s'affichaient (« Critère COMMERCE_008 ≥ 75 », « Base : Convention à calibrer ») ;
  5. à 7. page longue (toutes les recommandations dépliées, plan tout coché, critères N/D mêlés aux notés), score N/D sans explication, constats en double, dates ISO et « publication(s) » dans les sources, plan avant les critères.

## Décision

1. **Règles 1.1.0** (`frameworks/recommendation-rules.json`, migration de données `20261203090000_regles_1_1_donnees`, une migration par version des règles) :
   - les six règles « donnée manquante » exigent l'absence réelle des faits concernés (`absent`), plus seulement le statut N/D ;
   - nouvelle règle REC_165 « Objectif d’engagement non indiqué » : taux mesuré, objectif absent ;
   - doublons explicites : une règle de critère ne sort pas quand la règle d'observation plus précise sur le même défaut sort (liste de paires, pas de dédoublonnage générique, car deux règles d'un même critère peuvent viser deux défauts différents) ;
   - indicateurs rédigés avec le libellé du critère (« « Taux » noté 75/100 ou plus au prochain audit »), sans code.
2. **Nom de la marque** : colonne facultative `brand_kits.brand_name` (1 à 120 caractères, migration non destructive `20261203090100_nom_de_marque`), saisie dans le kit de marque (Web, Android). L'audit compare le nom du profil à ce nom seulement ; sans lui, aucune comparaison (N/D), jamais le nom de l'espace.
3. **Faits manquants** : les moteurs (TS et Dart, à parité, corpus régénéré) renvoient pour chaque critère N/D la liste `missing` des faits de sa grille Core non fournis. La justification enregistrée devient : conditions observées (critère noté par la grille), note de la personne (évaluation humaine), « Données manquantes pour le noter : « … » » (N/D), ou « Évaluation humaine nécessaire » / « Les données fournies ne suffisent pas » ; `missing` est enregistré.
4. **Lecture des audits déjà enregistrés** (aucune réécriture en base) : indicateurs à code réécrits avec le libellé, grille recopiée masquée (« Donnée non fournie dans cet audit »), dates ISO en français, pluriel accordé, constats identiques affichés une fois (le plus prioritaire).
5. **Page d'un audit** (Web et Android) : Score → Priorités → Critères → Plan → Évolution → Sources. Cinq priorités dépliées, les autres repliées ; plan pré-coché sur les priorités hautes et très hautes seulement ; critères N/D regroupés dans « Non évalué faute de données » avec ce qui manque ; score global N/D expliqué (dimensions sans données nommées), scores par dimension mis en avant ; « Fondé sur : » avec des libellés lisibles (« Pratique courante du métier », « Note du critère », « Donnée à fournir »).

## Conséquences

- Aucune recommandation ne prétend qu'une donnée fournie manque ; aucun code interne n'est affiché (tests Web et Android).
- La comparaison au nom de marque n'a lieu qu'avec un nom saisi : moins de faux constats, au prix d'un critère N/D tant que le kit n'est pas complété.
- Le contrat des lectures (ADR-0053) inclut `brand_name`.
