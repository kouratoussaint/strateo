begin;
select plan(13);

select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
$$, 'RLS activée sur toutes les tables publiques');

select is_empty($$
  select distinct table_name from information_schema.role_table_grants
  where grantee = 'anon' and table_schema = 'public'
$$, 'le rôle anonyme n''a aucun privilège sur les tables');

select is_empty($$
  select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind = 'f'
    and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
$$, 'toutes les fonctions fixent search_path');

select is_empty($$
  select c.table_name from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
  where c.table_schema = 'public' and c.column_name = 'workspace_id' and t.table_type = 'BASE TABLE'
    and c.table_name not in ('workspaces', 'security_logs', 'deletion_requests', 'ai_usage_logs', 'usage_quotas')
    and not exists (
      select 1 from information_schema.referential_constraints rc
      join information_schema.key_column_usage k on k.constraint_name = rc.constraint_name and k.table_schema = 'public'
      join information_schema.constraint_column_usage u on u.constraint_name = rc.unique_constraint_name
      where k.table_name = c.table_name and k.column_name = 'workspace_id' and u.table_name = 'workspaces'
    )
$$, 'toute table métier est rattachée à un espace par clé étrangère');

select ok(not has_function_privilege('anon', 'public.create_workspace(text, text)', 'execute'),
  'anonyme : create_workspace interdit');
select ok(has_function_privilege('authenticated', 'public.create_workspace(text, text)', 'execute'),
  'authentifié : create_workspace autorisé');
select ok(not has_function_privilege('authenticated', 'public.consume_ai_quota(text, uuid, uuid, text, integer, integer)', 'execute'),
  'authentifié : consommation de quota IA interdite (serveur seulement)');
select ok(not has_table_privilege('authenticated', 'public.security_logs', 'select'),
  'authentifié : journaux de sécurité illisibles');

select is((select count(*)::int from public.audit_criteria where framework_version = '1.0.0-draft'), 80, '80 critères');
select is((select count(*)::int from public.audit_dimensions where framework_version = '1.0.0-draft'), 8, '8 dimensions');
select is_empty($$
  select dimension_id from public.audit_criteria group by framework_version, dimension_id having sum(weight) <> 100
$$, 'somme des poids des critères = 100 par dimension');
select is_empty($$
  select platform from public.platform_weights group by framework_version, platform having sum(weight) <> 100
$$, 'somme des poids = 100 par plateforme');
select is((select count(*)::int from public.feature_flags where enabled), 0, 'toutes les fonctions futures sont masquées');

select * from finish();
rollback;
