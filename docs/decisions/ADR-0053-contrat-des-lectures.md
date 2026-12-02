# ADR-0053 — Preuves reliées à leur audit et contrat des lectures avec la base

- Statut : Acceptée (base, Web, Android, CI)
- Date : 2026-12-02
- Contexte : le propriétaire signale « Audit indisponible » à l'ouverture d'un audit enregistré sur Android (2026-12-02, 22 h 20). Les journaux de l'API montrent un refus 400 de la requête de détail à chaque essai : `PGRST200, Could not find a relationship between 'audits' and 'audit_evidence'`. La table `audit_evidence` n'était reliée qu'à `audit_sources`, pas directement à `audits` : PostgREST ne pouvait pas imbriquer les preuves dans un audit. Le Web envoie la même imbrication et aurait échoué de la même façon. Aucun test ne l'a vu : les tests des clients utilisent des doubles, les tests pgTAP n'exécutent pas les requêtes des clients.

## Décision

1. **Migration non destructive** `20261202230000_preuves_audit` : clé étrangère `audit_evidence (workspace_id, audit_id) → audits (workspace_id, id)` (suppression en cascade, comme les autres résultats) et index. Les lignes existantes la respectent (écrites par `save_core_audit`). Les applications déjà installées retrouvent l'écran d'un audit dès le déploiement, sans mise à jour.
2. **Contrat des lectures** : chaque client note, dans un test, les requêtes GET réellement produites par ses dépôts (Web : tous les dépôts appelés avec un `fetch` qui enregistre ; Android : `MockClient` HTTP). Les listes sont figées dans `tests/fixtures/rest/{web,android}-selects.json` ; un écart entre le code et la liste fait échouer le test du client.
3. **Rejouées contre une vraie base** par `scripts/check-rest-selects.mjs` :
   - dans `database-tests`, contre la pile Supabase locale de la CI, sous la RLS d'un compte de test confirmé (créé avec la clé d'administration *locale*) : toute requête refusée fait échouer la CI ;
   - dans `database-deploy`, après l'application des migrations en production, en lecture anonyme : seul un refus de structure (PGRST1xx/2xx, colonne ou table inconnue) fait échouer l'étape.

## Conséquences

- Une colonne renommée, une imbrication sans clé étrangère ou une table absente est détectée avant la fusion, et vérifiée en production après chaque déploiement de la base.
- Après toute modification d'une lecture : `UPDATE_REST_FIXTURES=1` sur le test du client concerné pour mettre la liste à jour (la revue de la PR montre la requête modifiée).
