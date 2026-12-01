-- Stratéo — Plateforme : cache d'analyse, configuration, modèles et quotas IA,
-- notifications, jetons d'appareil, journaux de sécurité, consentements, suppressions.
-- Les écritures « serveur » (cache, quotas, journaux) sont réservées à la clé secret
-- (rôle service_role) : aucune politique ne les ouvre aux clients.

create table public.analysis_cache (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  input_hash text not null check (input_hash ~ '^[0-9a-f]{64}$'),
  provider text not null check (provider in ('core', 'gemini', 'ollama')),
  model text not null check (char_length(model) between 1 and 100),
  engine_version text not null check (char_length(engine_version) between 1 and 40),
  result jsonb not null check (pg_column_size(result) <= 262144),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, input_hash, provider, model, engine_version)
);
create index analysis_cache_expiry_idx on public.analysis_cache (expires_at);

create table public.app_settings (
  key text primary key check (key ~ '^[a-z][a-z0-9_.]{1,63}$'),
  value jsonb not null,
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.feature_flags (
  key text primary key check (key ~ '^[a-z][a-z0-9_.]{1,63}$'),
  enabled boolean not null default false,
  description text not null check (char_length(description) between 1 and 300),
  updated_at timestamptz not null default now()
);
-- Fonctions futures masquées en V1 (docs/specifications/01-produit.md, 07-recette-roadmap.md).
insert into public.feature_flags (key, enabled, description) values
  ('ai.generative', false, 'IA générative (passerelle serveur, consentement requis) — ADR-0006'),
  ('auth.google', false, 'Connexion Google (client OAuth à configurer)'),
  ('roles.team', false, 'Rôles manager, collaborateur, observateur (V4)'),
  ('connectors.social_oauth', false, 'Connecteurs officiels des réseaux sociaux (V2)'),
  ('client.portal', false, 'Portail client invité (V2)'),
  ('coach.ai', false, 'Coach IA (V3)'),
  ('editorial.calendar', false, 'Calendrier éditorial (V3)'),
  ('studio', false, 'Studio de création (V3)'),
  ('reports.white_label', false, 'Rapports en marque blanche (V4)');

create table public.ai_models (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9._:-]{1,99}$'),
  provider text not null check (provider in ('gemini', 'ollama')),
  model text not null check (char_length(model) between 1 and 100),
  enabled boolean not null default false,
  reuses_customer_data boolean not null,
  daily_limit integer not null default 0 check (daily_limit >= 0),
  notes text check (notes is null or char_length(notes) <= 500),
  updated_at timestamptz not null default now()
);

create table public.usage_quotas (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('global', 'workspace', 'user')),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  provider text not null check (provider in ('gemini', 'ollama')),
  period_start date not null,
  limit_count integer not null check (limit_count >= 0),
  used_count integer not null default 0 check (used_count >= 0 and used_count <= limit_count),
  updated_at timestamptz not null default now(),
  check ((scope = 'workspace') = (workspace_id is not null)),
  check ((scope = 'user') = (user_id is not null))
);
create unique index usage_quotas_unique on public.usage_quotas
  (scope, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), provider, period_start);

create table public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete set null,
  user_id uuid references public.profiles (id) on delete set null,
  provider text not null check (provider in ('core', 'gemini', 'ollama')),
  model text not null check (char_length(model) between 1 and 100),
  outcome text not null check (outcome in ('success', 'cache_hit', 'quota_exceeded', 'consent_missing', 'invalid_output', 'error', 'timeout')),
  input_units integer check (input_units is null or input_units >= 0),
  output_units integer check (output_units is null or output_units >= 0),
  created_at timestamptz not null default now()
);
comment on table public.ai_usage_logs is 'Comptages seulement : aucun contenu, prompt ou réponse n''est journalisé.';

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  type text not null check (type in ('audit_completed', 'report_ready', 'task_due', 'sync_completed', 'quota_reached')),
  title text not null check (char_length(title) between 1 and 200),
  body text check (body is null or char_length(body) <= 1000),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 4096),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  token text not null unique check (char_length(token) between 10 and 4096),
  platform text not null check (platform in ('android', 'web')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table public.security_logs (
  id uuid primary key default gen_random_uuid(),
  event text not null check (event ~ '^[a-z][a-z0-9_.]{1,63}$'),
  user_id uuid,
  workspace_id uuid,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 4096),
  created_at timestamptz not null default now()
);
comment on table public.security_logs is 'Événements minimisés : jamais de secret, de jeton ni de texte complet.';

create table public.consent_records (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  purpose text not null check (purpose in ('ai_processing', 'ai_provider_data_reuse', 'public_data_prospecting')),
  granted boolean not null,
  policy_version text not null check (char_length(policy_version) between 1 and 40),
  created_at timestamptz not null default now()
);
create index consent_records_lookup on public.consent_records (workspace_id, purpose, seq desc);
comment on table public.consent_records is 'Journal append-only : le dernier enregistrement (seq) par finalité fait foi.';

create table public.deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  workspace_id uuid,
  scope text not null check (scope in ('workspace', 'account')),
  status text not null default 'pending_storage' check (status in ('pending_storage', 'completed', 'failed')),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  check ((status = 'completed') = (completed_at is not null))
);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['analysis_cache', 'app_settings', 'feature_flags', 'ai_models', 'usage_quotas',
    'ai_usage_logs', 'notifications', 'device_tokens', 'security_logs', 'consent_records', 'deletion_requests'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated', t);
  end loop;
end $$;

grant select on public.analysis_cache, public.app_settings, public.feature_flags, public.ai_models,
  public.usage_quotas, public.ai_usage_logs, public.notifications, public.device_tokens,
  public.consent_records, public.deletion_requests to authenticated;
revoke select on public.security_logs from authenticated;

create policy analysis_cache_select on public.analysis_cache for select to authenticated
  using (private.is_member(workspace_id));
create policy app_settings_select on public.app_settings for select to authenticated using (is_public);
create policy feature_flags_select on public.feature_flags for select to authenticated using (true);
create policy ai_models_select on public.ai_models for select to authenticated using (true);
create policy usage_quotas_select on public.usage_quotas for select to authenticated
  using ((scope = 'workspace' and private.is_member(workspace_id)) or (scope = 'user' and user_id = (select auth.uid())));
create policy ai_usage_logs_select on public.ai_usage_logs for select to authenticated
  using (user_id = (select auth.uid()) or (workspace_id is not null and private.can_manage(workspace_id)));

create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));
grant update (read_at) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;

create policy device_tokens_select on public.device_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy device_tokens_insert on public.device_tokens for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy device_tokens_delete on public.device_tokens for delete to authenticated
  using (user_id = (select auth.uid()));
grant insert (token, platform) on public.device_tokens to authenticated;
grant delete on public.device_tokens to authenticated;

create policy consent_records_select on public.consent_records for select to authenticated
  using (private.is_member(workspace_id));
create policy consent_records_insert on public.consent_records for insert to authenticated
  with check (private.can_manage(workspace_id) and user_id = (select auth.uid()));
grant insert (workspace_id, purpose, granted, policy_version) on public.consent_records to authenticated;

create policy deletion_requests_select on public.deletion_requests for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Fonctions
-- ---------------------------------------------------------------------------
-- Consentement en vigueur pour une finalité (dernier enregistrement).
create or replace function public.has_consent(p_workspace uuid, p_purpose text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((
    select c.granted from public.consent_records c
    where c.workspace_id = p_workspace and c.purpose = p_purpose
    order by c.seq desc
    limit 1
  ), false)
$$;
revoke all on function public.has_consent(uuid, text) from public, anon;
grant execute on function public.has_consent(uuid, text) to authenticated, service_role;

-- Consommation atomique d'un quota IA (appelée par l'Edge Function ai-gateway avec la clé secret).
-- Retourne false sans rien consommer si la limite serait dépassée : jamais de basculement payant.
create or replace function public.consume_ai_quota(
  p_scope text, p_workspace uuid, p_user uuid, p_provider text, p_limit integer, p_units integer default 1)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  if p_units is null or p_units < 1 or p_limit is null or p_limit < 0 then
    raise exception 'paramètres de quota invalides' using errcode = '22023';
  end if;
  if p_units > p_limit then
    return false;
  end if;
  insert into public.usage_quotas as q (scope, workspace_id, user_id, provider, period_start, limit_count, used_count)
  values (p_scope,
          case when p_scope = 'workspace' then p_workspace end,
          case when p_scope = 'user' then p_user end,
          p_provider, (now() at time zone 'utc')::date, p_limit, p_units)
  on conflict (scope, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid),
               coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), provider, period_start)
  do update set used_count = q.used_count + p_units,
                limit_count = excluded.limit_count,
                updated_at = now()
     where q.used_count + p_units <= excluded.limit_count
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$$;
revoke all on function public.consume_ai_quota(text, uuid, uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(text, uuid, uuid, text, integer, integer) to service_role;

-- Suppression d'un espace par son propriétaire : données effacées immédiatement (cascade),
-- fichiers du Storage purgés ensuite par un traitement serveur (statut pending_storage).
create or replace function public.delete_workspace(p_workspace uuid, p_confirm_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request uuid;
  v_name text;
begin
  if not private.is_owner(p_workspace) then
    raise exception 'réservé au propriétaire de l''espace' using errcode = '42501';
  end if;
  select w.name into v_name from public.workspaces w where w.id = p_workspace;
  if p_confirm_name is distinct from v_name then
    raise exception 'confirmation invalide : saisir le nom exact de l''espace' using errcode = '22023';
  end if;
  insert into public.deletion_requests (user_id, workspace_id, scope)
  values ((select auth.uid()), p_workspace, 'workspace')
  returning id into v_request;
  insert into public.security_logs (event, user_id, workspace_id)
  values ('workspace.deleted', (select auth.uid()), p_workspace);
  delete from public.workspaces where id = p_workspace;
  return v_request;
end;
$$;
revoke all on function public.delete_workspace(uuid, text) from public, anon;
grant execute on function public.delete_workspace(uuid, text) to authenticated;
