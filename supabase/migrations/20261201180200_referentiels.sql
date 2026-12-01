-- Stratéo — Référentiels publics versionnés (lecture seule pour les utilisateurs).
-- Données insérées par la migration générée suivante (scripts/generate-framework-sql.mjs).
-- Une version publiée est immuable : toute évolution crée une nouvelle version.

create table public.audit_frameworks (
  version text primary key check (version ~ '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$'),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  coverage_min numeric not null check (coverage_min between 0 and 100),
  calibration_required boolean not null default true,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'draft') = (published_at is null))
);

create table public.audit_dimensions (
  framework_version text not null references public.audit_frameworks (version) on delete cascade,
  id text not null check (id ~ '^[a-z_]+$'),
  weight numeric not null check (weight between 0 and 100),
  position smallint not null,
  primary key (framework_version, id)
);

create table public.audit_criteria (
  framework_version text not null,
  id text not null check (id ~ '^[A-Z]+_\d{3}$'),
  dimension_id text not null,
  label text not null check (char_length(label) between 1 and 120),
  weight numeric not null check (weight > 0 and weight <= 100),
  method text not null check (method in ('algorithmic', 'hybrid', 'ai')),
  position smallint not null,
  primary key (framework_version, id),
  foreign key (framework_version, dimension_id) references public.audit_dimensions (framework_version, id) on delete cascade
);

create table public.platform_weights (
  framework_version text not null,
  platform text not null check (platform in ('Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube')),
  dimension_id text not null,
  weight numeric not null check (weight between 0 and 100),
  primary key (framework_version, platform, dimension_id),
  foreign key (framework_version, dimension_id) references public.audit_dimensions (framework_version, id) on delete cascade
);

create table public.sector_profiles (
  framework_version text not null references public.audit_frameworks (version) on delete cascade,
  sector_id text not null references public.sectors (id),
  focus text not null check (char_length(focus) between 1 and 500),
  primary key (framework_version, sector_id)
);

create table public.recommendation_rules (
  framework_version text not null,
  id text not null check (id ~ '^REC_\d{3}$'),
  criterion_id text not null,
  trigger_text text not null check (char_length(trigger_text) between 1 and 300),
  action text not null check (char_length(action) between 1 and 300),
  requires_evidence boolean not null default true,
  kpi text not null check (char_length(kpi) between 1 and 300),
  cost_fcfa bigint check (cost_fcfa is null or cost_fcfa >= 0),
  priority_inputs jsonb,
  primary key (framework_version, id),
  foreign key (framework_version, criterion_id) references public.audit_criteria (framework_version, id) on delete cascade
);

-- Immuabilité des versions publiées.
create or replace function private.guard_published_framework()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_version text := coalesce(to_jsonb(old) ->> 'framework_version', to_jsonb(new) ->> 'framework_version');
begin
  if exists (select 1 from public.audit_frameworks f where f.version = v_version and f.status <> 'draft') then
    raise exception 'référentiel % publié : immuable, créer une nouvelle version', v_version using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create or replace function private.guard_framework_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'référentiel publié : suppression interdite' using errcode = '42501';
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (new.coverage_min, new.calibration_required, new.published_at)
      is distinct from (old.coverage_min, old.calibration_required, old.published_at) then
    raise exception 'référentiel publié : seules les transitions de statut sont permises' using errcode = '42501';
  end if;
  if not ((old.status = new.status)
       or (old.status = 'draft' and new.status = 'published')
       or (old.status = 'published' and new.status = 'retired')) then
    raise exception 'transition de statut de référentiel interdite : % → %', old.status, new.status using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger audit_frameworks_guard before update or delete on public.audit_frameworks
  for each row execute function private.guard_framework_status();

do $$
declare
  t text;
begin
  foreach t in array array['audit_dimensions', 'audit_criteria', 'platform_weights', 'sector_profiles',
    'recommendation_rules'] loop
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function private.guard_published_framework()',
      t || '_guard', t);
  end loop;
  foreach t in array array['audit_frameworks', 'audit_dimensions', 'audit_criteria', 'platform_weights',
    'sector_profiles', 'recommendation_rules'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_read', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
