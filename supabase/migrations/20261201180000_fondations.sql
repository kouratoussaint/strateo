-- Stratéo — Fondations : profils, espaces (workspaces), membres, contrôle d'accès.
-- docs/specifications/03-donnees-securite.md ; ADR-0002, ADR-0008.
-- Principe : RLS sur toutes les tables, aucune auto-attribution de rôle, création
-- atomique espace + propriétaire via fonction vérifiée, anonymes sans aucun accès.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Déclencheur générique : horodatage, version de synchronisation, immuabilité
-- des colonnes d'identité (id, workspace_id, created_at).
-- ---------------------------------------------------------------------------
create or replace function private.touch_row()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  old_ws text := to_jsonb(old) ->> 'workspace_id';
  new_ws text := to_jsonb(new) ->> 'workspace_id';
begin
  if new.id is distinct from old.id then
    raise exception 'identifiant immuable' using errcode = '42501';
  end if;
  if old_ws is distinct from new_ws then
    raise exception 'workspace_id immuable : une donnée ne change pas d''espace' using errcode = '42501';
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profils (1 ligne par utilisateur Supabase Auth)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) between 1 and 80),
  account_mode text check (account_mode in ('business', 'creator', 'smm', 'agency')),
  preferences jsonb not null default '{}'::jsonb
    check (jsonb_typeof(preferences) = 'object' and pg_column_size(preferences) <= 16384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);
comment on table public.profiles is 'Profil applicatif ; mode de compte choisi à l''onboarding (agence simplifiée en V1).';

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_row();

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 80), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Espaces : un espace par entreprise, créateur, client ou prospect (isolation stricte)
-- ---------------------------------------------------------------------------
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  type text not null check (type in ('business', 'creator', 'client', 'prospect')),
  status text not null default 'active' check (status in ('active', 'archived')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  check ((status = 'archived') = (archived_at is not null))
);
create index workspaces_owner_idx on public.workspaces (owner_id);

create trigger workspaces_touch before update on public.workspaces
  for each row execute function private.touch_row();

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'collaborator', 'viewer')),
  status text not null default 'active' check (status in ('active', 'invited', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (workspace_id, user_id)
);
create unique index workspace_members_one_owner on public.workspace_members (workspace_id) where role = 'owner';
create index workspace_members_user_idx on public.workspace_members (user_id) where status = 'active';

create trigger workspace_members_touch before update on public.workspace_members
  for each row execute function private.touch_row();

-- ---------------------------------------------------------------------------
-- Fonctions d'autorisation (SECURITY DEFINER pour lire les adhésions sans récursion RLS)
-- ---------------------------------------------------------------------------
create or replace function private.workspace_role(p_workspace uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.workspace_members m
  where m.workspace_id = p_workspace
    and m.user_id = (select auth.uid())
    and m.status = 'active'
$$;

create or replace function private.is_member(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.workspace_role(p_workspace) is not null
$$;

-- Écriture de contenu (audits, imports, tâches) : propriétaire, manager, collaborateur, espace actif.
create or replace function private.can_write(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.workspace_role(p_workspace) in ('owner', 'manager', 'collaborator'), false)
    and exists (select 1 from public.workspaces w where w.id = p_workspace and w.status = 'active')
$$;

-- Gestion de l'espace (fiche, marque, objectifs, profils sociaux) : propriétaire, manager, espace actif.
create or replace function private.can_manage(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.workspace_role(p_workspace) in ('owner', 'manager'), false)
    and exists (select 1 from public.workspaces w where w.id = p_workspace and w.status = 'active')
$$;

create or replace function private.is_owner(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.workspace_role(p_workspace) = 'owner', false)
$$;

revoke all on function private.workspace_role(uuid), private.is_member(uuid), private.can_write(uuid),
  private.can_manage(uuid), private.is_owner(uuid) from public;
grant execute on function private.workspace_role(uuid), private.is_member(uuid), private.can_write(uuid),
  private.can_manage(uuid), private.is_owner(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

create policy profiles_select_self on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_self on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy workspaces_select_members on public.workspaces
  for select to authenticated using (private.is_member(id));
create policy workspaces_update_managers on public.workspaces
  for update to authenticated using (private.can_manage(id)) with check (private.can_manage(id));

create policy workspace_members_select_members on public.workspace_members
  for select to authenticated using (private.is_member(workspace_id));
-- Aucune politique INSERT/UPDATE/DELETE : adhésions gérées uniquement par fonctions vérifiées.

-- Privilèges : anonymes exclus ; colonnes modifiables restreintes.
revoke all on public.profiles, public.workspaces, public.workspace_members from anon;
revoke insert, update, delete, truncate, references, trigger on public.profiles, public.workspaces,
  public.workspace_members from authenticated;
grant select on public.profiles, public.workspaces, public.workspace_members to authenticated;
grant update (display_name, account_mode, preferences) on public.profiles to authenticated;
grant update (name) on public.workspaces to authenticated;

-- ---------------------------------------------------------------------------
-- API : création atomique, archivage, conversion prospect → client
-- ---------------------------------------------------------------------------
create or replace function public.create_workspace(p_name text, p_type text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if v_user is null then
    raise exception 'authentification requise' using errcode = '42501';
  end if;
  if p_type is null or p_type not in ('business', 'creator', 'client', 'prospect') then
    raise exception 'type d''espace invalide' using errcode = '22023';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 120 then
    raise exception 'nom d''espace invalide (1 à 120 caractères)' using errcode = '22023';
  end if;
  if (select count(*) from public.workspaces w where w.owner_id = v_user) >= 200 then
    raise exception 'nombre maximal d''espaces atteint' using errcode = '54000';
  end if;
  -- Le profil existe normalement (déclencheur sur auth.users) ; filet de sécurité.
  insert into public.profiles (id) values (v_user) on conflict (id) do nothing;

  insert into public.workspaces (owner_id, name, type)
  values (v_user, btrim(p_name), p_type)
  returning id into v_id;

  insert into public.workspace_members (workspace_id, user_id, role, status)
  values (v_id, v_user, 'owner', 'active');
  return v_id;
end;
$$;

create or replace function public.set_workspace_archived(p_workspace uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_owner(p_workspace) then
    raise exception 'réservé au propriétaire de l''espace' using errcode = '42501';
  end if;
  update public.workspaces
     set status = case when p_archived then 'archived' else 'active' end,
         archived_at = case when p_archived then now() else null end
   where id = p_workspace;
end;
$$;

create or replace function public.convert_prospect_to_client(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_owner(p_workspace) then
    raise exception 'réservé au propriétaire de l''espace' using errcode = '42501';
  end if;
  update public.workspaces set type = 'client' where id = p_workspace and type = 'prospect';
  if not found then
    raise exception 'seul un espace prospect peut être converti' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.create_workspace(text, text), public.set_workspace_archived(uuid, boolean),
  public.convert_prospect_to_client(uuid) from public, anon;
grant execute on function public.create_workspace(text, text), public.set_workspace_archived(uuid, boolean),
  public.convert_prospect_to_client(uuid) to authenticated;
