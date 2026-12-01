-- Stratéo — Audits : pipeline, sources, preuves, résultats par critère, scores,
-- recommandations, plans d'action et rapports. Règles du Stratéo Score (ADR-0005)
-- reprises en contraintes : N/D sans note, note seulement si évalué, preuve obligatoire.

create table public.audits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid,
  type text not null check (type in ('full', 'profile', 'visual', 'text', 'performance', 'creative_ad', 'prospect')),
  platform text check (platform in ('Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube')),
  period_start date not null,
  period_end date not null,
  status text not null default 'draft' check (status in ('draft', 'queued', 'validating', 'preprocessing',
    'analyzing', 'scoring', 'generating', 'completed', 'partial', 'failed', 'cancelled')),
  mode text not null default 'core' check (mode in ('core', 'ai')),
  framework_version text not null references public.audit_frameworks (version),
  error_code text check (error_code is null or error_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  check (period_end >= period_start),
  unique (workspace_id, id),
  unique (workspace_id, id, framework_version),
  foreign key (workspace_id, account_id) references public.social_accounts (workspace_id, id) on delete set null (account_id)
);
create index audits_ws_idx on public.audits (workspace_id, created_at desc);
create index audits_account_idx on public.audits (workspace_id, account_id, period_end desc);

-- Transitions autorisées du pipeline (progression réelle uniquement, docs/02-architecture.md).
create or replace function private.audit_transition_allowed(p_from text, p_to text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_from = p_to or (p_from, p_to) in (
    ('draft', 'queued'), ('draft', 'cancelled'),
    ('queued', 'validating'), ('queued', 'cancelled'), ('queued', 'failed'),
    ('validating', 'preprocessing'), ('validating', 'draft'), ('validating', 'failed'), ('validating', 'cancelled'),
    ('preprocessing', 'analyzing'), ('preprocessing', 'failed'), ('preprocessing', 'cancelled'),
    ('analyzing', 'scoring'), ('analyzing', 'failed'), ('analyzing', 'cancelled'),
    ('scoring', 'generating'), ('scoring', 'failed'), ('scoring', 'cancelled'),
    ('generating', 'completed'), ('generating', 'partial'), ('generating', 'failed'), ('generating', 'cancelled'),
    ('failed', 'queued')
  )
$$;

create or replace function private.guard_audit_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'un audit commence à l''état draft' using errcode = '22023';
    end if;
    return new;
  end if;
  if not private.audit_transition_allowed(old.status, new.status) then
    raise exception 'transition d''audit interdite : % → %', old.status, new.status using errcode = '22023';
  end if;
  if old.status in ('completed', 'partial', 'cancelled')
     and (new.account_id, new.type, new.platform, new.period_start, new.period_end, new.mode, new.framework_version)
       is distinct from (old.account_id, old.type, old.platform, old.period_start, old.period_end, old.mode, old.framework_version) then
    raise exception 'audit terminé : paramètres immuables' using errcode = '42501';
  end if;
  if old.status = 'draft' and new.status = 'queued' then
    new.started_at := now();
  end if;
  if new.status in ('completed', 'partial') and old.status <> new.status then
    new.completed_at := now();
  end if;
  return new;
end;
$$;
create trigger audits_status_guard before insert or update on public.audits
  for each row execute function private.guard_audit_status();

-- Les données d'un audit terminé sont figées (reproductibilité du score).
create or replace function private.guard_finished_audit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_audit uuid := coalesce((to_jsonb(new) ->> 'audit_id')::uuid, (to_jsonb(old) ->> 'audit_id')::uuid);
begin
  if exists (select 1 from public.audits a where a.id = v_audit and a.status in ('completed', 'partial', 'cancelled'))
     and current_user not in ('service_role', 'postgres', 'supabase_admin') then
    -- Suppression en cascade de l'audit lui-même : autorisée.
    if tg_op = 'DELETE' and not exists (select 1 from public.audits a where a.id = v_audit) then
      return old;
    end if;
    raise exception 'audit terminé : résultats figés' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
create table public.audit_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  audit_id uuid not null,
  stage text not null check (stage in ('validating', 'preprocessing', 'analyzing', 'scoring', 'generating')),
  status text not null default 'pending' check (status in ('pending', 'running', 'succeeded', 'failed', 'cancelled')),
  attempt smallint not null default 0 check (attempt between 0 and 10),
  max_attempts smallint not null default 3 check (max_attempts between 1 and 10),
  lease_until timestamptz,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  last_error_code text check (last_error_code is null or last_error_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  check (attempt <= max_attempts),
  unique (workspace_id, idempotency_key),
  foreign key (workspace_id, audit_id) references public.audits (workspace_id, id) on delete cascade
);
create index audit_jobs_pending_idx on public.audit_jobs (status, lease_until) where status in ('pending', 'running', 'failed');

create table public.audit_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  audit_id uuid not null,
  import_id uuid,
  kind text not null check (kind in ('import', 'manual_entry', 'public_url', 'api')),
  provenance text not null check (char_length(provenance) between 1 and 500),
  captured_at timestamptz,
  consent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (workspace_id, audit_id, id),
  check (kind <> 'public_url' or consent),
  foreign key (workspace_id, audit_id) references public.audits (workspace_id, id) on delete cascade,
  foreign key (workspace_id, import_id) references public.data_imports (workspace_id, id) on delete set null (import_id)
);

create table public.audit_evidence (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  audit_id uuid not null,
  source_id uuid not null,
  evidence_source text not null check (evidence_source in ('api', 'export', 'public_verified', 'screenshot',
    'manual_entry', 'ocr', 'ai_qualitative')),
  confidence numeric check (confidence is null or confidence between 0 and 1),
  indispensable boolean not null default true,
  excerpt text check (excerpt is null or char_length(excerpt) <= 1000),
  position jsonb check (position is null or (jsonb_typeof(position) = 'object' and pg_column_size(position) <= 2048)),
  media_asset_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (workspace_id, audit_id, id),
  foreign key (workspace_id, audit_id, source_id) references public.audit_sources (workspace_id, audit_id, id) on delete cascade,
  foreign key (workspace_id, media_asset_id) references public.media_assets (workspace_id, id) on delete set null (media_asset_id)
);

-- Toutes les preuves citées doivent appartenir au même audit (aucune référence croisée).
create or replace function private.check_evidence_ids()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.evidence_ids is not null and cardinality(new.evidence_ids) > 0 then
    if cardinality(new.evidence_ids) > 50 then
      raise exception 'trop de preuves citées (50 maximum)' using errcode = '22023';
    end if;
    if exists (
      select 1 from unnest(new.evidence_ids) as e(id)
      where not exists (
        select 1 from public.audit_evidence ev
        where ev.id = e.id and ev.audit_id = new.audit_id and ev.workspace_id = new.workspace_id
      )
    ) then
      raise exception 'preuve inconnue ou appartenant à un autre audit' using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;

create table public.criterion_results (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  audit_id uuid not null,
  framework_version text not null,
  criterion_id text not null,
  status text not null check (status in ('evaluated', 'unavailable', 'not_applicable')),
  score numeric check (score is null or score between 0 and 100),
  evidence_ids uuid[] not null default '{}',
  method text not null check (method in ('algorithmic', 'hybrid', 'ai', 'manual')),
  method_coefficient numeric check (method_coefficient is null or (method_coefficient > 0 and method_coefficient <= 1)),
  justification text check (justification is null or char_length(justification) <= 2000),
  missing text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (audit_id, criterion_id),
  check ((status = 'evaluated') = (score is not null)),
  check (status <> 'evaluated' or cardinality(evidence_ids) >= 1),
  foreign key (workspace_id, audit_id, framework_version)
    references public.audits (workspace_id, id, framework_version) on delete cascade,
  foreign key (framework_version, criterion_id) references public.audit_criteria (framework_version, id)
);

create table public.dimension_results (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  audit_id uuid not null,
  framework_version text not null,
  dimension_id text not null,
  weight numeric not null check (weight between 0 and 100),
  excluded boolean not null,
  score numeric check (score is null or score between 0 and 100),
  coverage numeric check (coverage is null or coverage between 0 and 100),
  evaluated_count smallint not null check (evaluated_count >= 0),
  unavailable_count smallint not null check (unavailable_count >= 0),
  not_applicable_count smallint not null check (not_applicable_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (audit_id, dimension_id),
  foreign key (workspace_id, audit_id, framework_version)
    references public.audits (workspace_id, id, framework_version) on delete cascade,
  foreign key (framework_version, dimension_id) references public.audit_dimensions (framework_version, id)
);

create table public.audit_scores (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  audit_id uuid not null unique,
  framework_version text not null,
  platform text check (platform in ('Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube')),
  weights_source text not null check (weights_source in ('platform', 'general')),
  status text not null check (status in ('published', 'partial', 'insufficient_coverage', 'unavailable')),
  global_score numeric check (global_score is null or global_score between 0 and 100),
  score_level text check (score_level in ('excellent', 'very_good', 'good', 'needs_improvement', 'insufficient')),
  coverage numeric check (coverage is null or coverage between 0 and 100),
  coverage_level text check (coverage_level in ('insufficient', 'partial', 'acceptable', 'high', 'very_complete')),
  reliability numeric check (reliability is null or reliability between 0 and 1),
  engine_version text not null check (char_length(engine_version) between 1 and 40),
  config_hash text check (config_hash is null or config_hash ~ '^[0-9a-f]{64}$'),
  computed_at timestamptz not null default now(),
  -- Renseigné uniquement par le recalcul serveur (Edge Function, clé secret) : non modifiable par les clients.
  server_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  check ((global_score is not null) = (status in ('published', 'partial'))),
  check ((global_score is null) = (score_level is null)),
  check ((coverage is null) = (coverage_level is null)),
  check (status <> 'unavailable' or coverage is null),
  foreign key (workspace_id, audit_id, framework_version)
    references public.audits (workspace_id, id, framework_version) on delete cascade
);

create table public.recommendations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  audit_id uuid not null,
  framework_version text not null,
  criterion_id text,
  rule_id text,
  source text not null check (source in ('rule', 'ai', 'manual')),
  observation text not null check (char_length(observation) between 1 and 1000),
  evidence_ids uuid[] not null default '{}',
  action text not null check (char_length(action) between 1 and 500),
  impact numeric check (impact is null or impact between 0 and 100),
  urgency numeric check (urgency is null or urgency between 0 and 100),
  ease numeric check (ease is null or ease between 0 and 100),
  affordability numeric check (affordability is null or affordability between 0 and 100),
  priority numeric check (priority is null or priority between 0 and 100),
  priority_level text check (priority_level in ('very_high', 'high', 'medium', 'low')),
  priority_override_reason text check (priority_override_reason is null or char_length(priority_override_reason) <= 300),
  cost_fcfa bigint check (cost_fcfa is null or cost_fcfa >= 0),
  effort text check (effort in ('low', 'medium', 'high')),
  kpi text check (kpi is null or char_length(kpi) <= 300),
  status text not null default 'open' check (status in ('open', 'accepted', 'dismissed', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (workspace_id, id),
  check (source <> 'rule' or rule_id is not null),
  foreign key (workspace_id, audit_id, framework_version)
    references public.audits (workspace_id, id, framework_version) on delete cascade,
  foreign key (framework_version, criterion_id) references public.audit_criteria (framework_version, id),
  foreign key (framework_version, rule_id) references public.recommendation_rules (framework_version, id)
);
create index recommendations_audit_idx on public.recommendations (workspace_id, audit_id, priority desc nulls last);

create table public.action_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  audit_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  horizon_days smallint not null default 30 check (horizon_days between 1 and 365),
  status text not null default 'active' check (status in ('active', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (workspace_id, id),
  foreign key (workspace_id, audit_id) references public.audits (workspace_id, id) on delete set null (audit_id)
);

create table public.action_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  plan_id uuid not null,
  recommendation_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  description text check (description is null or char_length(description) <= 2000),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done', 'cancelled')),
  priority_level text check (priority_level in ('very_high', 'high', 'medium', 'low')),
  due_at timestamptz,
  completed_at timestamptz,
  assignee_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  check ((status = 'done') = (completed_at is not null)),
  foreign key (workspace_id, plan_id) references public.action_plans (workspace_id, id) on delete cascade,
  foreign key (workspace_id, recommendation_id) references public.recommendations (workspace_id, id) on delete set null (recommendation_id)
);
create index action_tasks_plan_idx on public.action_tasks (workspace_id, plan_id, status, due_at);

create or replace function private.stamp_task_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'done' and new.completed_at is null then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;
create trigger action_tasks_completion before insert or update of status on public.action_tasks
  for each row execute function private.stamp_task_completion();

create table public.audit_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  audit_id uuid not null,
  template_version text not null check (char_length(template_version) between 1 and 40),
  generated_at timestamptz not null default now(),
  asset_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  foreign key (workspace_id, audit_id) references public.audits (workspace_id, id) on delete cascade,
  foreign key (workspace_id, asset_id) references public.media_assets (workspace_id, id) on delete set null (asset_id)
);

-- ---------------------------------------------------------------------------
-- Déclencheurs, RLS et privilèges
-- ---------------------------------------------------------------------------
create trigger criterion_results_evidence before insert or update on public.criterion_results
  for each row execute function private.check_evidence_ids();
create trigger recommendations_evidence before insert or update on public.recommendations
  for each row execute function private.check_evidence_ids();

do $$
declare
  t text;
begin
  foreach t in array array['audits', 'audit_jobs', 'audit_sources', 'audit_evidence', 'criterion_results',
    'dimension_results', 'audit_scores', 'recommendations', 'action_plans', 'action_tasks', 'audit_reports'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.touch_row()',
      t || '_touch', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.is_member(workspace_id))',
      t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.can_write(workspace_id))',
      t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (private.can_write(workspace_id)) with check (private.can_write(workspace_id))',
      t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (private.can_write(workspace_id))',
      t || '_delete', t);
  end loop;

  foreach t in array array['audit_sources', 'audit_evidence', 'criterion_results', 'dimension_results', 'audit_scores'] loop
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function private.guard_finished_audit()',
      t || '_frozen', t);
  end loop;
end $$;

-- server_verified_at n'est jamais modifiable par un client.
revoke insert, update on public.audit_scores from authenticated;
grant insert (workspace_id, audit_id, framework_version, platform, weights_source, status, global_score, score_level,
  coverage, coverage_level, reliability, engine_version, config_hash, computed_at)
  on public.audit_scores to authenticated;
grant update (status, global_score, score_level, coverage, coverage_level, reliability, engine_version, config_hash,
  computed_at, weights_source, platform)
  on public.audit_scores to authenticated;

-- Réservation atomique d'une étape (bail) : idempotente, tentatives bornées, RLS appliquée.
create or replace function public.claim_audit_job(p_job uuid, p_lease_seconds integer default 60)
returns public.audit_jobs
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job public.audit_jobs;
begin
  if p_lease_seconds is null or p_lease_seconds not between 5 and 900 then
    raise exception 'durée de bail invalide (5 à 900 s)' using errcode = '22023';
  end if;
  update public.audit_jobs j
     set status = 'running',
         attempt = j.attempt + 1,
         lease_until = now() + make_interval(secs => p_lease_seconds)
   where j.id = p_job
     and j.attempt < j.max_attempts
     and (j.status = 'pending'
          or j.status = 'failed'
          or (j.status = 'running' and j.lease_until < now()))
  returning j.* into v_job;
  return v_job;
end;
$$;
revoke all on function public.claim_audit_job(uuid, integer) from public, anon;
grant execute on function public.claim_audit_job(uuid, integer) to authenticated, service_role;
