# Modèle relationnel et sécurité
Toutes les tables métier privées portent workspace_id UUID et timestamps, FK vers workspace ; contraintes composites (workspace_id,id) pour empêcher références croisées. UUID PK, created_at/updated_at timestamptz, version pour sync ; suppression/archivage documentés. Les référentiels publics en lecture seule, versions immuables une fois publiées. Migrations SQL à implémenter et tester avant production.

| Tables V1 | Champs/relations essentiels |
|---|---|
| profiles | id = auth.users.id, display_name, preferences |
| workspaces | id, owner_id, name, type, status |
| workspace_members | workspace_id, user_id, role, status ; unique paire |
| business_profiles | workspace_id unique, sector, country, city, description, audience, contact professionnel |
| brand_kits | workspace_id, logo asset, palette, fonts |
| business_objectives | workspace_id, objective, metric, target, deadline |
| social_accounts | workspace_id, platform, profile_url, external_id nullable, status |
| social_posts | workspace_id, account_id, published_at, caption, source_id |
| account_metrics, post_metrics | période, metric_key, value nullable, unit, denominator, source_id |
| media_assets, data_imports | type, hash, size, storage_key, origin, retention, status |
| audit_frameworks, audit_dimensions, audit_criteria | version, ids, poids, règles |
| platform_weights, sector_profiles, recommendation_rules | version et config |
| audits | workspace_id, account_id nullable, type, period_start/end, status, framework_version, mode |
| audit_jobs | audit_id, stage, status, attempt, lease_until, idempotency_key |
| audit_sources, audit_evidence | audit_id, provenance, date, extrait/position, reliability, consent |
| criterion_results | audit_id, criterion_id, status, score nullable, evidence_ids, method, justification |
| dimension_results, audit_scores | audit_id, score nullable, coverage, reliability, config hash |
| recommendations | audit_id, criterion_id, rule_id, observation, evidence, action, priority, cost, effort, KPI |
| action_plans, action_tasks | workspace_id, audit_id, recommendation_id, status, due_at |
| audit_reports | audit_id, template_version, generated_at, asset nullable |
| analysis_cache | workspace_id, input_hash, model/version, result, expiry |
| app_settings, feature_flags, ai_models | configuration admin |
| ai_usage_logs, usage_quotas | workspace/user, provider, timestamp, counts, limits |
| notifications, device_tokens | user, type, read_at, token protégé |
| security_logs, consent_records, deletion_requests | événements minimisés, consentement, suivi suppression |

V2+ : social_connections (jetons serveur chiffrés), competitors, benchmark_profiles, editorial_calendars, content_plans, content_drafts, coach_sessions/messages, subscriptions, team invitations. Ne pas créer de tables inutilisées sans besoin.

RLS activée sur toutes les tables privées ; contrôle membership actif et rôle sur chaque opération, WITH CHECK pour INSERT/UPDATE. Pas d’auto-attribution de rôle. Création atomique espace+propriétaire via fonction vérifiée. Les jetons et clés privilégiées ne sont jamais exposés au client ; accès Storage contrôlé par espace, URL signée courte. Les administrateurs techniques n’ont pas accès au contenu par défaut. Journaliser sans secrets ni textes complets. Tester IDOR, escalade de rôle, références croisées, bucket privé, suppression, exports, JWT expirés, accès anonyme. Clés dans GitHub Secrets et secrets Supabase. Sauvegardes privées chiffrées et restauration testée. Respecter consentement, suppression et minimisation ; vérifier obligations locales avant bêta.

API logique : createWorkspace, createAudit, addSource, validateAudit, runAuditStage, getAudit, cancelAudit, exportReport, createActionPlan, updateTask, deleteWorkspace. Auth requise, validation schéma, contrôle tenant serveur et limites de taille. Pour URL : pas de requêtes vers réseaux privés/localhost, redirections contrôlées, HTTP(S) uniquement, protection SSRF ; privilégier URL de référence sans extraction arbitraire.
