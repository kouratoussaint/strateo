# ADR-0009 — Modèle de données multiclient et sécurité

**Statut** : Acceptée · 2026-12-01

## Contexte
La V1 doit isoler strictement chaque client d'un SMM, préparer les rôles d'équipe sans les exposer, et rester dans 500 Mo de base (offre gratuite).

## Décision
- **Un espace (`workspaces`) par entité auditée** : `business`, `creator`, `client`, `prospect`. Le portefeuille d'un SMM est l'ensemble des espaces dont il est membre. La conversion prospect → client change seulement le type (historique conservé), par le propriétaire.
- **Rôles** `owner`, `manager`, `collaborator`, `viewer` dans `workspace_members` ; seul `owner` est attribué en V1 (fonction `create_workspace`). Aucune politique d'insertion ou de modification des adhésions : pas d'auto-attribution possible.
- **Autorisations** centralisées dans `private.is_member / can_write / can_manage / is_owner` (SECURITY DEFINER, `search_path` vide). Un espace archivé est en lecture seule.
- **Isolation** : toute table métier porte `workspace_id` ; les références internes utilisent des clés composites `(workspace_id, id)` ; un déclencheur interdit de changer `id` ou `workspace_id` ; les preuves citées par un résultat doivent appartenir au même audit.
- **Règles du score en base** : note obligatoire si et seulement si `evaluated`, preuve obligatoire, N/D sans note, score global seulement si publiable ; résultats figés quand l'audit est terminé ; `server_verified_at` réservé au recalcul serveur.
- **Écritures serveur** (cache d'analyse, quotas IA, journaux, notifications) : aucune politique client ; clé secret uniquement. Quotas consommés atomiquement sans jamais dépasser la limite.
- **Stockage** : bucket privé `workspace-files`, chemin `<workspace_id>/…`, 10 Mo, types MIME limités.
- **Référentiels** versionnés, lecture seule, immuables une fois publiés ; données générées depuis `frameworks/*.json` et vérifiées en CI.
- **Suppression** : `delete_workspace` (propriétaire, confirmation par le nom) efface les données en cascade et trace une demande `pending_storage` pour la purge des fichiers par un traitement serveur.

## Conséquences
Tests pgTAP exécutés en CI sur la vraie pile Supabase et en local sans Docker (`scripts/db-test-local.sh`). Les tests de mutation ont confirmé qu'une politique trop large, une contrainte N/D retirée ou un stockage sans contrôle d'espace font échouer la CI.

## Contrôles du projet distant (2026-12-01)
- Vérifications SQL : 41 tables, toutes avec RLS ; aucun privilège anonyme ; toutes les fonctions fixent `search_path` ; accès anonyme refusé et utilisateur sans espace limité au référentiel public (testé en se faisant passer pour ces rôles, dans une transaction annulée).
- Advisors Supabase acceptés en connaissance de cause :
  - `authenticated_security_definer_function_executable` (4) : `create_workspace`, `set_workspace_archived`, `convert_prospect_to_client`, `delete_workspace` sont des RPC **voulues** ; chacune vérifie elle-même l'identité, le rôle et les entrées, et c'est le seul moyen d'écrire dans `workspace_members` / `workspaces`.
  - `rls_enabled_no_policy` sur `security_logs` : voulu, table réservée au serveur.
  - Performances (index de clés étrangères manquants, index inutilisés) : base vide ; index ciblés à ajouter selon les requêtes réelles (phases 9–12) plutôt que 43 index a priori.

