# Supabase

Phase 6 (PLAN.md) — rien n'est encore appliqué à un projet distant.

- `migrations/` : SQL versionné (tables V1 de `docs/specifications/03-donnees-securite.md`), RLS sur toutes les tables privées, contraintes composites `(workspace_id, id)`, fonction atomique `create_workspace`.
- `functions/` : Edge Functions Deno/TS (`ai-gateway`, `run-audit-stage`, `export-report`…), clé **secret** uniquement côté serveur (ADR-0008).
- `tests/` : tests pgTAP (IDOR, escalade de rôle, références croisées, accès anonyme, Storage privé).

Développement : Supabase CLI + Docker en local et dans GitHub Actions (`database-tests`). Le projet distant n'est créé qu'après décision du propriétaire (ADR-0002) ; les migrations distantes passent uniquement par le workflow manuel `database-deploy`.
