-- Phase 9 : kit de marque (ADR-0033). Additive : une fonction de contrôle, deux colonnes, une table ; aucune donnée
-- existante modifiée.
-- Les logos (client et préparateur du rapport) sont enregistrés dans la base, réduits sur l'appareil en PNG de
-- 400 px au plus et 200 Ko au plus (base64) : ils disparaissent avec l'espace ou le compte, sans fichier orphelin
-- dans le Storage (aucun traitement serveur de purge n'existe encore, ADR-0027).

create or replace function private.is_logo_png(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  -- PNG en base64 : signature 89 50 4E 47 0D 0A 1A 0A (« iVBORw0KGgo »), 204 800 octets au plus (273 068 caractères).
  select p is null
      or (char_length(p) between 16 and 273068 and p like 'iVBORw0KGgo%' and p ~ '^[A-Za-z0-9+/]+={0,2}$')
$$;
revoke all on function private.is_logo_png(text) from public;
grant execute on function private.is_logo_png(text) to authenticated, service_role;

-- Logo du client (ou de l'entreprise) dans son kit de marque. Modifiable par le propriétaire et le manager (RLS
-- existante de brand_kits).
alter table public.brand_kits
  add column logo_png text check (private.is_logo_png(logo_png)),
  add column logo_sha256 text check (logo_sha256 is null or logo_sha256 ~ '^[0-9a-f]{64}$'),
  add constraint brand_kits_logo_complet check ((logo_png is null) = (logo_sha256 is null));

comment on column public.brand_kits.logo_png is
  'Logo du client : PNG réduit sur l''appareil (400 px, 200 Ko au plus), base64 (ADR-0033).';

-- Logo du préparateur des rapports (SMM, agence, consultant) : propre au compte, jamais visible des autres.
create table public.profile_logos (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  logo_png text not null check (private.is_logo_png(logo_png)),
  logo_sha256 text not null check (logo_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);

comment on table public.profile_logos is
  'Logo affiché dans les rapports de l''utilisateur (« Préparé par ») ; supprimé avec le compte (ADR-0033).';

create or replace function private.touch_profile_logo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'identifiant immuable' using errcode = '42501';
  end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger profile_logos_touch before update on public.profile_logos
  for each row execute function private.touch_profile_logo();

alter table public.profile_logos enable row level security;
create policy profile_logos_select_self on public.profile_logos
  for select to authenticated using (user_id = (select auth.uid()));
create policy profile_logos_insert_self on public.profile_logos
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy profile_logos_update_self on public.profile_logos
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy profile_logos_delete_self on public.profile_logos
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.profile_logos from anon;
revoke truncate, references, trigger on public.profile_logos from authenticated;
grant select, insert, update, delete on public.profile_logos to authenticated;
