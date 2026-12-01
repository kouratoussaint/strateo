# Supabase — base de données Stratéo

Modèle et règles : [ADR-0009](../docs/decisions/ADR-0009-modele-donnees.md). Environnements : [ADR-0002](../docs/decisions/ADR-0002-environnements-quotas.md).

**Projet distant** : `tyqkdufxzhvjuvlsfssc` (`eu-north-1`), configuration publique dans [`config/supabase.public.json`](../config/supabase.public.json). Les 7 migrations sont appliquées et vérifiées (empreintes identiques au dépôt).

| Migration | Contenu |
|---|---|
| `…180000_fondations` | Profils, espaces, membres, fonctions d'autorisation, création/archivage/conversion d'espace |
| `…180100_espaces` | Secteurs, fiche entreprise, imports, médias, kit de marque, objectifs, profils sociaux, publications, métriques |
| `…180200_referentiels` | Tables versionnées du référentiel (lecture seule, immuables une fois publiées) |
| `…180300_referentiel_v1_donnees` | **Généré** par `scripts/generate-framework-sql.mjs` depuis `frameworks/*.json` |
| `…180400_audits` | Audits et pipeline, tâches à bail, sources, preuves, résultats, scores, recommandations, plans, rapports |
| `…180500_plateforme` | Cache d'analyse, configuration, feature flags, modèles et quotas IA, notifications, jetons, journaux, consentements, suppressions |
| `…180600_stockage` | Bucket privé `workspace-files` et politiques par espace |

## API exposée (RPC)
`create_workspace(nom, type)`, `set_workspace_archived(espace, bool)`, `convert_prospect_to_client(espace)`, `delete_workspace(espace, nom_de_confirmation)`, `claim_audit_job(tâche, bail_s)`, `has_consent(espace, finalité)`. Serveur uniquement : `consume_ai_quota(...)`.

## Tests
- CI : workflow `database-tests` (`supabase start` puis `supabase test db` et `supabase db lint`).
- Local sans Docker : `./scripts/db-test-local.sh` (PostgreSQL 16+ et pgTAP requis ; `scripts/sql/supabase-stubs.sql` imite le strict minimum de `auth` et `storage`).

## Règles
- Toute nouvelle table : `workspace_id` + clé composite, `created_at/updated_at/version`, déclencheur `private.touch_row`, RLS + politiques, `revoke all … from anon`, test pgTAP d'isolation.
- Migrations distantes uniquement via le workflow manuel `database-deploy` (essai à blanc par défaut ; `DROP`/`TRUNCATE` bloqués sauf `allow_destructive` après sauvegarde). Secrets requis : `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`.
