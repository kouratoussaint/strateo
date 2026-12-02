-- Phase 9 : administration de la plateforme (ADR-0038). Vue d'ensemble faite de comptages seulement (aucune donnée
-- personnelle ni aucun contenu), quotas des modèles d'IA, erreurs, versions et fonctions (drapeaux). Réservée aux
-- personnes désignées par le propriétaire dans platform_admins (aucune auto-désignation possible) ; chaque
-- modification est journalisée. Additive uniquement.

create table public.platform_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  granted_at timestamptz not null default now(),
  note text check (note is null or char_length(note) <= 200)
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
comment on table public.platform_admins is
  'Administrateurs de la plateforme, désignés par le propriétaire (SQL côté serveur) ; aucune politique : invisible des applications.';

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.platform_admins a where a.user_id = (select auth.uid()))
$$;
revoke all on function private.is_platform_admin() from public;
grant execute on function private.is_platform_admin() to authenticated;

-- Pour l'interface : afficher ou non l'entrée « Administration ».
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_platform_admin()
$$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function private.require_platform_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not private.is_platform_admin() then
    raise exception 'administration réservée' using errcode = '42501';
  end if;
  return (select auth.uid());
end;
$$;
revoke all on function private.require_platform_admin() from public;

-- Vue d'ensemble : comptages et réglages, jamais d'identité, de contenu ni de détail de journal.
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := now() - interval '30 days';
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'generated_at', now(),
    'users', jsonb_build_object(
      'total', (select count(*) from public.profiles),
      'new_30d', (select count(*) from public.profiles where created_at >= v_since)
    ),
    'workspaces', jsonb_build_object(
      'active', (select count(*) from public.workspaces where status = 'active'),
      'archived', (select count(*) from public.workspaces where status = 'archived'),
      'by_type', coalesce((select jsonb_object_agg(type, n) from (
        select type, count(*) as n from public.workspaces where status = 'active' group by type) t), '{}'::jsonb)
    ),
    'audits', jsonb_build_object(
      'total', (select count(*) from public.audits where status in ('completed', 'partial')),
      'last_30d', (select count(*) from public.audits where status in ('completed', 'partial') and created_at >= v_since),
      'unfinished', (select count(*) from public.audits
        where status not in ('completed', 'partial', 'failed', 'cancelled') and created_at < now() - interval '1 day')
    ),
    'plans', jsonb_build_object(
      'active', (select count(*) from public.action_plans where status = 'active'),
      'tasks_open', (select count(*) from public.action_tasks where status in ('todo', 'in_progress')),
      'tasks_done', (select count(*) from public.action_tasks where status = 'done')
    ),
    'ai', jsonb_build_object(
      'models', coalesce((select jsonb_agg(jsonb_build_object(
          'id', m.id, 'provider', m.provider, 'model', m.model, 'enabled', m.enabled, 'daily_limit', m.daily_limit,
          'reuses_customer_data', m.reuses_customer_data, 'notes', m.notes) order by m.id)
        from public.ai_models m), '[]'::jsonb),
      'usage_today', coalesce((select jsonb_agg(jsonb_build_object('provider', q.provider, 'used', q.used_count,
          'limit', q.limit_count) order by q.provider)
        from public.usage_quotas q where q.scope = 'global' and q.period_start = current_date), '[]'::jsonb),
      'outcomes_30d', coalesce((select jsonb_object_agg(outcome, n) from (
        select outcome, count(*) as n from public.ai_usage_logs where created_at >= v_since group by outcome) o), '{}'::jsonb)
    ),
    'errors', jsonb_build_object(
      'ai_30d', (select count(*) from public.ai_usage_logs
        where created_at >= v_since and outcome in ('error', 'timeout', 'invalid_output')),
      'deletions_failed', (select count(*) from public.deletion_requests where status = 'failed'),
      'deletions_pending', (select count(*) from public.deletion_requests
        where status = 'pending_storage' and requested_at < now() - interval '1 day'),
      'security_30d', coalesce((select jsonb_object_agg(event, n) from (
        select event, count(*) as n from public.security_logs where created_at >= v_since group by event) e), '{}'::jsonb)
    ),
    'versions', jsonb_build_object(
      'settings', coalesce((select s.value from public.app_settings s where s.key = 'app.versions'), '{}'::jsonb),
      'engines_30d', coalesce((select jsonb_agg(jsonb_build_object('engine_version', v.engine_version,
          'framework_version', v.framework_version, 'audits', v.n) order by v.n desc, v.engine_version)
        from (select sc.engine_version, sc.framework_version, count(*) as n
              from public.audit_scores sc join public.audits a on a.id = sc.audit_id
              where a.created_at >= v_since group by sc.engine_version, sc.framework_version) v), '[]'::jsonb)
    ),
    'flags', coalesce((select jsonb_agg(jsonb_build_object('key', f.key, 'enabled', f.enabled,
        'description', f.description, 'updated_at', f.updated_at) order by f.key)
      from public.feature_flags f), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- Fonction (drapeau) activée ou désactivée ; journalisée.
create or replace function public.admin_set_feature_flag(p_key text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := private.require_platform_admin();
begin
  if p_enabled is null then
    raise exception 'état requis' using errcode = '22023';
  end if;
  update public.feature_flags set enabled = p_enabled, updated_at = now() where key = p_key;
  if not found then
    raise exception 'fonction inconnue' using errcode = 'P0002';
  end if;
  insert into public.security_logs (event, user_id, details)
  values ('admin.feature_flag', v_admin, jsonb_build_object('key', p_key, 'enabled', p_enabled));
end;
$$;
revoke all on function public.admin_set_feature_flag(text, boolean) from public, anon;
grant execute on function public.admin_set_feature_flag(text, boolean) to authenticated;

-- Quota quotidien d'un modèle d'IA (0 = aucun appel) et activation ; journalisés. Un modèle activé n'agit que si sa
-- clé est configurée côté serveur ; le quota borne l'usage aux offres gratuites.
create or replace function public.admin_set_ai_model(p_id text, p_enabled boolean, p_daily_limit integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := private.require_platform_admin();
begin
  if p_enabled is null or p_daily_limit is null or p_daily_limit < 0 or p_daily_limit > 100000 then
    raise exception 'quota invalide : entier de 0 à 100 000' using errcode = '22023';
  end if;
  update public.ai_models set enabled = p_enabled, daily_limit = p_daily_limit, updated_at = now() where id = p_id;
  if not found then
    raise exception 'modèle inconnu' using errcode = 'P0002';
  end if;
  insert into public.security_logs (event, user_id, details)
  values ('admin.ai_model', v_admin, jsonb_build_object('id', p_id, 'enabled', p_enabled, 'daily_limit', p_daily_limit));
end;
$$;
revoke all on function public.admin_set_ai_model(text, boolean, integer) from public, anon;
grant execute on function public.admin_set_ai_model(text, boolean, integer) to authenticated;

-- Versions des applications (publiques : les applications pourront inviter à se mettre à jour) ; journalisées.
-- Clés admises : android_min, android_latest, web_min ; valeurs X.Y.Z ou null.
create or replace function public.admin_set_versions(p_versions jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := private.require_platform_admin();
  v_key text;
  v_value jsonb;
begin
  if p_versions is null or jsonb_typeof(p_versions) <> 'object' then
    raise exception 'versions invalides' using errcode = '22023';
  end if;
  for v_key, v_value in select * from jsonb_each(p_versions) loop
    if v_key not in ('android_min', 'android_latest', 'web_min') then
      raise exception 'clé de version inconnue : %', v_key using errcode = '22023';
    end if;
    if jsonb_typeof(v_value) <> 'null'
       and (jsonb_typeof(v_value) <> 'string' or (v_value #>> '{}') !~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$') then
      raise exception 'version invalide pour % : X.Y.Z attendu', v_key using errcode = '22023';
    end if;
  end loop;
  insert into public.app_settings (key, value, is_public, updated_at)
  values ('app.versions', jsonb_strip_nulls(p_versions), true, now())
  on conflict (key) do update set value = excluded.value, is_public = true, updated_at = now();
  insert into public.security_logs (event, user_id, details)
  values ('admin.versions', v_admin, jsonb_strip_nulls(p_versions));
end;
$$;
revoke all on function public.admin_set_versions(jsonb) from public, anon;
grant execute on function public.admin_set_versions(jsonb) to authenticated;
