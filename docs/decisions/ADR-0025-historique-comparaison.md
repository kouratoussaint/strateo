# ADR-0025 — Historique : comparaison compatible et suppression d'un audit

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : spécification « Historique : consultation, comparaison compatible, suppression » (01-produit) ; règles de comparaison du score (04-score : même plateforme, méthode, durée de période comparable, critères communs, recalcul sur l'intersection signalé ; écart de durée ≤ 10 %, 00-audit-kit).

## Décision

1. **La comparaison est faite par le moteur de score** (`compareAudits`, TS et Dart à parité, ADR-0007) à partir des résultats enregistrés : critères, scores et preuves (source et confiance relues avec l'audit). Aucun calcul parallèle dans l'interface.
2. **Audits proposés** : les audits terminés (complet ou partiel) de l'espace antérieurs à l'audit affiché (fin de période, puis date de réalisation), du plus récent au plus ancien ; le plus récent est présélectionné, les autres restent au choix.
3. **Affichage** : si les audits ne sont pas comparables, les raisons sont données en clair (réseau, référentiel, méthode, durée, aucun critère commun) et **aucun écart n'est affiché**. Sinon : nombre de critères communs, avertissement si les scores ont été recalculés sur l'intersection, score de chaque audit sur ces critères, évolution en points (N/D si l'un des deux scores n'est pas publiable), écarts par critère du plus grand au plus petit. Méthode « ai » dès qu'un critère a été apprécié par l'IA ou de façon hybride, sinon « core ».
4. **Données incomplètes** (preuve manquante, valeur hors bornes) : « Comparaison impossible », sans planter la page.
5. **Suppression** : fonction SQL `delete_audit(p_audit)` (`SECURITY INVOKER`, RLS `can_write`) qui supprime en une transaction l'audit, ses résultats (cascade autorisée par le garde des résultats figés) et **les plans d'action créés à partir de lui** ; idempotente (`false` si déjà absent ou invisible), refusée aux lecteurs. Confirmation explicite dans l'interface (« irréversible »), refusée sur un espace archivé.

## Conséquences

- La comparaison n'a besoin d'aucun stockage supplémentaire ; un tableau de bord d'évolution pourra réutiliser le même calcul.
- **Contrôle des migrations destructrices affiné** : le grep du workflow `database-deploy` signalait toute occurrence de `delete from`, y compris dans le corps d'une fonction (qui ne s'exécute pas pendant la migration). `scripts/check-destructive-sql.mjs` analyse désormais le SQL réellement exécuté : commentaires retirés, corps de `CREATE FUNCTION/PROCEDURE` exclus, blocs `DO` et chaînes conservés (SQL dynamique possible), privilège `truncate` d'un GRANT/REVOKE distingué de l'instruction `TRUNCATE`. Testé (`node --test`) dans `database-tests`, y compris sur toutes les migrations du dépôt. Une vraie suppression de données ou d'objets reste bloquée sans `allow_destructive`.
- Migration additive (`20261202130000_suppression_audit.sql`), 12 assertions pgTAP (lecteur refusé, autre utilisateur sans effet, suppression complète, autres audits conservés, nouvelle tentative, anonyme refusé).
