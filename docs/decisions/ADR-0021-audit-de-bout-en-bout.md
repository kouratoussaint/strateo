# ADR-0021 — Audit Core de bout en bout : saisie, analyse sur l'appareil, enregistrement atomique

**Statut** : Acceptée · 2026-12-02 · phase 9 · complète ADR-0014 et ADR-0019

## Contexte
Le parcours de référence (docs/specifications/01-produit.md) va de l'import des données au résultat, aux conseils et au plan d'action. Le moteur d'audit Core (ADR-0014) est déterministe et existe en TypeScript et en Dart ; le MVP privilégie un traitement local ou par étapes courtes pilotées par le client (docs/specifications/02-architecture.md). La base impose un pipeline à transitions contrôlées et fige les résultats d'un audit terminé (phase 6).

## Décision
1. **Saisie guidée** : paramètres (type, réseau, profil enregistré, période dans le fuseau de l'espace), puis profil, statistiques du compte et publications. **Champ vide = non relevé** (N/D, jamais 0) ; « absent du profil » doit être coché explicitement ; présences à trois états (oui, non, non relevé). Les publications sont un échantillon sauf si l'utilisateur déclare la liste complète (ADR-0010). L'utilisateur atteste que les données proviennent de sources autorisées (aucun mot de passe de réseau social).
2. **Analyse sur l'appareil** par `runCoreAudit` avec le référentiel versionné ; aperçu du score et des principales recommandations avant enregistrement ; retour possible à la saisie sans perte.
3. **Preuves** : chaque bloc de données (profil, statistiques, publications) devient une source et une preuve identifiées par des **UUID générés côté client**, utilisés tels quels par le moteur : les preuves citées par les critères et les recommandations sont donc exactement celles enregistrées (déclencheur `check_evidence_ids`).
4. **Enregistrement atomique et idempotent** par `save_core_audit(jsonb)` (SECURITY INVOKER : RLS appliquée) : audit, sources, preuves, notes, dimensions, score et recommandations en **une transaction** qui suit les transitions réelles `draft → queued → validating → preprocessing → analyzing → scoring → generating → completed|partial`. Un nouvel envoi avec le même identifiant renvoie l'audit existant ; une incohérence (preuve étrangère, critère inconnu) annule tout. Les résultats sont ensuite figés.
5. **Méthode enregistrée** : notation Core → `algorithmic` ; évaluation humaine → `manual` ; sinon la méthode du référentiel. Les recommandations fondées sur une donnée manquante n'ont pas de preuve par nature.
6. **Restitution** : score (ou motif de non-publication), dimensions, recommandations triées par priorité avec effort, coût estimé, indicateur et base, critères du périmètre (N/D explicites), sources et méthode (« sans intelligence artificielle », aucune garantie de résultat).

## Conséquences
- Le score calculé par le client est enregistré avec `server_verified_at` vide : un recalcul serveur (Edge Function avec la clé secrète) pourra le confirmer plus tard sans changer le schéma.
- Les imports de fichiers (CSV/XLSX, PDF, images) alimenteront la même saisie et la même fonction d'enregistrement.
- Écran d'audit chargé à la demande (≈ 39 Ko compressés : moteurs et référentiel).
