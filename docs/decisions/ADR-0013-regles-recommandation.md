# ADR-0013 — Règles de recommandation structurées (recommendation-engine)

**Statut** : Acceptée, valeurs à calibrer (pilote) · 2026-12-01

## Contexte
Le kit fournit 18 règles en texte libre (« Biographie absente ») et des entrées de priorité « à contextualiser » : elles ne sont pas exécutables (docs/00-audit-kit.md §3.4). La spécification fixe la priorité (0,4 impact + 0,3 urgence + 0,2 facilité + 0,1 accessibilité financière), ses seuils, les dérogations (erreurs graves, confidentialité) et un objectif de 150 règles, sans benchmark inventé.

## Décision
1. **Référentiel** : `frameworks/recommendation-rules.json` (schéma JSON, 164 règles, les 80 critères couverts). REC_001 à REC_018 reprennent les règles du kit (mêmes identifiants et critères). `rules.seed.json` reste l'original du kit.
2. **Conditions exécutables** : arbre `all` / `any` / `not` de feuilles sur la note d'un critère, le statut d'un critère ou un **fait** du catalogue `frameworks/fact-catalog.json` (70 faits typés, unité, source, critères concernés). Un fait absent est N/D : la feuille est fausse (sauf `absent`). Un critère absent de l'entrée est hors du périmètre de l'audit.
3. **Base de chaque règle**, affichée avec le conseil : `observation` (constat), `criterion` (note sur l'échelle 0/25/50/75/100 du kit), `objective` (objectif déclaré par l'utilisateur), `trend` (période comparable), `standard` (WCAG 4,5:1), `platform_guideline` (formats sourcés), `convention` (**seuil indicatif à calibrer**), `missing_data` (donnée à fournir). Aucun seuil n'est présenté comme une norme du marché.
4. **Preuve** : une règle déclenchée doit citer au moins une preuve (critère ou fait) ; sinon elle est écartée et signalée (`suppressed`). Seules les règles `missing_data` n'exigent pas de preuve.
5. **Priorité** : entrées d'expert entières 0–100 par règle, formule de la spécification non arrondie, niveaux sur la valeur non arrondie (80/60/40, epsilon 1e-9). Dérogations `confidentiality` puis `critical` placées en tête, niveau « très élevée », priorité calculée conservée pour information.
6. **Contexte** : règle ignorée si la dimension a un poids nul sur la plateforme (ex. service sur TikTok), si la plateforme ou le secteur ne correspondent pas (secteur inconnu ou « general » : règle conservée), ou si le critère est N/A.
7. **Explicabilité** : chaque conseil porte les conditions satisfaites (sujet, libellé, opérateur, seuil, valeur observée, unité) et ses preuves.
8. **Coût** : `0` seulement pour les actions sans dépense (accessibilité 100) ; sinon `null` (inconnu), jamais un montant inventé.
9. **Diffusion** : `scripts/generate-rules.mjs` intègre règles et faits (texte JSON validé au chargement) aux moteurs Dart et TypeScript et génère la migration de données (insertion ou mise à jour, jamais de suppression) ; la CI vérifie la synchronisation.

## Conséquences
- Chaque règle est testée automatiquement : un cas qui la déclenche, un cas qui ne la déclenche pas, un cas sans preuve (résolution de sa condition par intervalles), en TS et en Dart (corpus de parité).
- Les entrées de priorité et les seuils `convention` sont à calibrer lors du pilote (100 pages, évaluateurs humains) ; une nouvelle version des règles accompagnera la publication du référentiel.
