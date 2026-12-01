-- Stratéo — Données d'un espace : fiche, marque, objectifs, profils sociaux, imports,
-- médias, publications et métriques. Toutes les tables portent workspace_id ; les
-- références entre tables passent par des clés composites (workspace_id, id) pour
-- rendre impossible toute référence croisée entre espaces.

-- Secteurs (référentiel public, lecture seule)
create table public.sectors (
  id text primary key check (id ~ '^[a-z_]+$'),
  label text not null check (char_length(label) between 1 and 80),
  position smallint not null
);
insert into public.sectors (id, label, position) values
  ('restaurant', 'Restauration', 1),
  ('mode', 'Mode et habillement', 2),
  ('education', 'Éducation et formation', 3),
  ('commerce', 'Commerce', 4),
  ('services', 'Services', 5),
  ('institution', 'Institution', 6),
  ('association', 'Association', 7),
  ('tourisme', 'Tourisme et hôtellerie', 8),
  ('immobilier', 'Immobilier', 9),
  ('agence', 'Agence', 10),
  ('createur', 'Créateur de contenu', 11),
  ('artisanat', 'Artisanat', 12),
  ('general', 'Général', 13);

-- Validation d'une palette : tableau de 0 à 12 couleurs #RRGGBB.
create or replace function private.is_hex_palette(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 12
     and not exists (
       select 1 from jsonb_array_elements(p) e
       where jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '^#[0-9A-Fa-f]{6}$'
     )
$$;

create or replace function private.is_text_array(p jsonb, max_items integer, max_len integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= max_items
     and not exists (
       select 1 from jsonb_array_elements(p) e
       where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') not between 1 and max_len
     )
$$;

-- ---------------------------------------------------------------------------
create table public.business_profiles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces (id) on delete cascade,
  sector_id text not null default 'general' references public.sectors (id),
  country text not null default 'BF' check (country ~ '^[A-Z]{2}$'),
  city text check (city is null or char_length(city) between 1 and 120),
  description text check (description is null or char_length(description) <= 2000),
  audience text check (audience is null or char_length(audience) <= 1000),
  contact_email text check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  contact_phone text check (contact_phone is null or contact_phone ~ '^\+?[0-9 ().-]{6,30}$'),
  website text check (website is null or (website ~* '^https?://' and char_length(website) <= 500)),
  timezone text not null default 'Africa/Ouagadougou' check (char_length(timezone) between 3 and 64),
  currency text not null default 'XOF' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);

create table public.data_imports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('image', 'screenshot', 'csv', 'xlsx', 'pdf', 'manual')),
  file_name text check (file_name is null or char_length(file_name) between 1 and 255),
  mime_type text check (mime_type is null or char_length(mime_type) <= 100),
  size_bytes bigint check (size_bytes is null or size_bytes between 0 and 10485760),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  storage_key text,
  origin text not null check (origin in ('upload', 'manual_entry', 'export', 'public_verified')),
  status text not null default 'pending' check (status in ('pending', 'validated', 'rejected', 'expired')),
  validated_at timestamptz,
  validated_by uuid references public.profiles (id) on delete set null,
  retention_until timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (workspace_id, id),
  check (storage_key is null or (storage_key like workspace_id::text || '/%' and char_length(storage_key) <= 512)),
  check ((kind = 'manual') = (storage_key is null)),
  check ((status = 'validated') = (validated_at is not null))
);
create index data_imports_ws_idx on public.data_imports (workspace_id, created_at desc);
create index data_imports_retention_idx on public.data_imports (retention_until) where retention_until is not null;

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('logo', 'thumbnail', 'evidence', 'report', 'original')),
  mime_type text not null check (char_length(mime_type) <= 100),
  size_bytes bigint not null check (size_bytes between 0 and 10485760),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_key text not null check (char_length(storage_key) <= 512),
  origin text not null check (origin in ('upload', 'generated', 'manual_entry')),
  import_id uuid,
  retention_until timestamptz,
  status text not null default 'active' check (status in ('active', 'pending_deletion')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (workspace_id, id),
  check (storage_key like workspace_id::text || '/%'),
  foreign key (workspace_id, import_id) references public.data_imports (workspace_id, id) on delete set null (import_id)
);
create index media_assets_ws_idx on public.media_assets (workspace_id, kind);

create table public.brand_kits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces (id) on delete cascade,
  logo_asset_id uuid,
  palette jsonb not null default '[]'::jsonb check (private.is_hex_palette(palette)),
  fonts jsonb not null default '[]'::jsonb check (private.is_text_array(fonts, 6, 80)),
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  foreign key (workspace_id, logo_asset_id) references public.media_assets (workspace_id, id) on delete set null (logo_asset_id)
);

create table public.business_objectives (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  objective text not null check (char_length(btrim(objective)) between 1 and 300),
  metric text check (metric is null or char_length(metric) between 1 and 120),
  target numeric check (target is null or target >= 0),
  deadline date,
  status text not null default 'active' check (status in ('active', 'achieved', 'abandoned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);
create index business_objectives_ws_idx on public.business_objectives (workspace_id);

create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  platform text not null check (platform in ('Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube')),
  profile_url text not null check (profile_url ~* '^https://' and char_length(profile_url) <= 500),
  handle text check (handle is null or char_length(handle) between 1 and 100),
  external_id text check (external_id is null or char_length(external_id) <= 200),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (workspace_id, id),
  unique (workspace_id, platform, profile_url)
);

create table public.social_posts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid not null,
  published_at timestamptz,
  format text not null default 'other'
    check (format in ('image', 'carousel', 'video', 'reel', 'story', 'text', 'link', 'other')),
  caption text check (caption is null or char_length(caption) <= 10000),
  permalink text check (permalink is null or (permalink ~* '^https://' and char_length(permalink) <= 500)),
  source_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (workspace_id, id),
  foreign key (workspace_id, account_id) references public.social_accounts (workspace_id, id) on delete cascade,
  foreign key (workspace_id, source_id) references public.data_imports (workspace_id, id) on delete set null (source_id)
);
create index social_posts_account_idx on public.social_posts (workspace_id, account_id, published_at desc);

-- Métriques : valeur NULL = N/D (jamais 0 par défaut). Toujours période, source, unité.
create table public.account_metrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid not null,
  period_start date not null,
  period_end date not null,
  metric_key text not null check (metric_key ~ '^[a-z][a-z0-9_]{1,63}$'),
  value numeric check (value is null or value >= 0),
  unit text not null check (unit in ('count', 'percent', 'seconds', 'fcfa')),
  denominator text check (denominator is null or denominator ~ '^[a-z][a-z0-9_]{1,63}$'),
  source_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  check (period_end >= period_start),
  unique (workspace_id, account_id, period_start, period_end, metric_key),
  foreign key (workspace_id, account_id) references public.social_accounts (workspace_id, id) on delete cascade,
  foreign key (workspace_id, source_id) references public.data_imports (workspace_id, id) on delete set null (source_id)
);

create table public.post_metrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  post_id uuid not null,
  metric_key text not null check (metric_key ~ '^[a-z][a-z0-9_]{1,63}$'),
  value numeric check (value is null or value >= 0),
  unit text not null check (unit in ('count', 'percent', 'seconds', 'fcfa')),
  measured_at timestamptz,
  source_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (workspace_id, post_id, metric_key),
  foreign key (workspace_id, post_id) references public.social_posts (workspace_id, id) on delete cascade,
  foreign key (workspace_id, source_id) references public.data_imports (workspace_id, id) on delete set null (source_id)
);

-- ---------------------------------------------------------------------------
-- Déclencheurs, RLS et privilèges
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['business_profiles', 'data_imports', 'media_assets', 'brand_kits',
    'business_objectives', 'social_accounts', 'social_posts', 'account_metrics', 'post_metrics'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.touch_row()',
      t || '_touch', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.is_member(workspace_id))',
      t || '_select', t);
  end loop;

  -- Gestion de l'espace : propriétaire et manager.
  foreach t in array array['business_profiles', 'brand_kits', 'business_objectives', 'social_accounts'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check (private.can_manage(workspace_id))',
      t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (private.can_manage(workspace_id)) with check (private.can_manage(workspace_id))',
      t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (private.can_manage(workspace_id))',
      t || '_delete', t);
  end loop;

  -- Contenus d'audit : propriétaire, manager, collaborateur.
  foreach t in array array['data_imports', 'media_assets', 'social_posts', 'account_metrics', 'post_metrics'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check (private.can_write(workspace_id))',
      t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (private.can_write(workspace_id)) with check (private.can_write(workspace_id))',
      t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (private.can_write(workspace_id))',
      t || '_delete', t);
  end loop;
end $$;

alter table public.sectors enable row level security;
create policy sectors_read on public.sectors for select to authenticated using (true);
revoke all on public.sectors from anon;
revoke insert, update, delete, truncate, references, trigger on public.sectors from authenticated;
grant select on public.sectors to authenticated;

-- Traçabilité de la validation manuelle des extractions : imposée côté serveur.
create or replace function private.stamp_import_validation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'validated' and (tg_op = 'INSERT' or old.status is distinct from 'validated') then
    new.validated_at := now();
    new.validated_by := (select auth.uid());
  elsif new.status <> 'validated' then
    new.validated_at := null;
    new.validated_by := null;
  end if;
  return new;
end;
$$;
create trigger data_imports_validation before insert or update of status on public.data_imports
  for each row execute function private.stamp_import_validation();
