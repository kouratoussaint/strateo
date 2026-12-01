# ADR-0014 — Audit en mode Core (audit-engine)

**Statut** : Acceptée, seuils à calibrer (pilote) · 2026-12-01

## Contexte
Le mode Core doit produire un audit complet sans IA (ADR-0006) : mesures, notes des critères, Stratéo Score, recommandations, avec une progression réelle du pipeline. Le kit impose : zéro uniquement si l'absence est constatée, N/D jamais zéro, critères « IA » non notés sans IA, pas de benchmark inventé, score explicable.

## Décision
1. **Chaîne** : données de l'audit → `deriveFacts` (faits du catalogue, avec preuves) → `scoreCriteria` (notes 0/25/50/75/100) → `computeScore` (ADR-0005) → `evaluateRules` (ADR-0013). Même code en Dart (hors connexion) et TypeScript (Web, serveur), parité vérifiée.
2. **Relevé des données** : un champ absent signifie « non relevé » (N/D) ; `null` signifie « relevé et vide ». Une liste de publications est un échantillon sauf déclaration contraire (ADR-0010).
3. **Notation Core par paliers** (`frameworks/core-scoring.json`, 46 critères) : premier palier dont la condition (grammaire des règles) est vraie **et** justifiée par une preuve. Aucun palier : N/D. Bases affichées : constat, objectif déclaré, tendance, norme (WCAG), recommandation de plateforme, convention à calibrer.
   - Critères **hybrides** : le Core note seulement ce qui est constaté (absence = 0) ou plafonne à 75 sans vérification humaine.
   - Critères **IA** : le Core ne peut constater qu'une absence (0) ; la validation du référentiel le vérifie.
   - **Sans objectif déclaré**, taux d'engagement et fréquence restent N/D : aucun repère de marché n'est inventé.
4. **Évaluations humaines** : pour un critère hybride ou IA que le Core ne conclut pas, une note sur l'échelle du kit peut être saisie, avec sa preuve (`manual_entry`). Interdite sur un critère algorithmique.
5. **Faits saisis** (`manualFacts`, ex. taux de réponse relevé sur la plateforme) : typés par le catalogue, prioritaires sur une mesure, preuve `manual_entry` (fiabilité 0,65).
6. **Périmètre par type d'audit** (complet, profil, visuel, texte, performances, publicité créative, prospection) : critères hors périmètre passés en N/A, donc exclus du score et des recommandations ; un audit visuel donne le score de la dimension visuelle.
7. **Sans objet par plateforme** : couverture sur Instagram/TikTok, textes alternatifs sur TikTok/YouTube.
8. **Pipeline** : transitions identiques à `private.audit_transition_allowed` (test croisé avec la migration SQL) ; progression réelle = étapes franchies ÷ 6 ; état final `completed` si le score est publié en couverture élevée, sinon `partial`.

## Conséquences
- Un audit sans donnée ne produit que des conseils « donnée à fournir », jamais une note.
- Les paliers `convention` sont des propositions explicites à calibrer lors du pilote ; ils figurent dans la justification de chaque note.
