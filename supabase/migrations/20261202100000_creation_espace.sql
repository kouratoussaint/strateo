-- Phase 9 : création d'un espace complet (espace, adhésion du propriétaire, profil d'activité) en une seule
-- opération atomique et idempotente. L'identifiant est fourni par le client : une nouvelle tentative (double
-- clic, reprise hors connexion, réseau instable) renvoie le même espace au lieu d'en créer un second.
-- Additive uniquement : create_workspace(text, text) reste disponible.

create or replace function public.setup_workspace(
  p_id uuid,
  p_name text,
  p_type text,
  p_sector text default 'general',
  p_country text default 'BF',
  p_city text default null,
  p_timezone text default 'Africa/Ouagadougou'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_owner uuid;
  v_city text := nullif(btrim(coalesce(p_city, '')), '');
begin
  if v_user is null then
    raise exception 'authentification requise' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'identifiant requis' using errcode = '22023';
  end if;

  -- Idempotence : un espace déjà créé avec cet identifiant par le même utilisateur est renvoyé tel quel.
  select w.owner_id into v_owner from public.workspaces w where w.id = p_id;
  if found then
    if v_owner = v_user then
      return p_id;
    end if;
    raise exception 'identifiant indisponible' using errcode = '42501';
  end if;

  if p_type is null or p_type not in ('business', 'creator', 'client', 'prospect') then
    raise exception 'type d''espace invalide' using errcode = '22023';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 120 then
    raise exception 'nom d''espace invalide (1 à 120 caractères)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.sectors s where s.id = coalesce(p_sector, 'general')) then
    raise exception 'secteur inconnu' using errcode = '22023';
  end if;
  if p_country is null or p_country !~ '^[A-Z]{2}$' then
    raise exception 'pays invalide (code ISO à deux lettres)' using errcode = '22023';
  end if;
  if v_city is not null and char_length(v_city) > 120 then
    raise exception 'ville invalide (120 caractères au plus)' using errcode = '22023';
  end if;
  if p_timezone is null or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_timezone) then
    raise exception 'fuseau horaire inconnu' using errcode = '22023';
  end if;
  if (select count(*) from public.workspaces w where w.owner_id = v_user) >= 200 then
    raise exception 'nombre maximal d''espaces atteint' using errcode = '54000';
  end if;

  insert into public.profiles (id) values (v_user) on conflict (id) do nothing;

  begin
    insert into public.workspaces (id, owner_id, name, type) values (p_id, v_user, btrim(p_name), p_type);
  exception when unique_violation then
    -- Deux demandes simultanées avec le même identifiant : la seconde renvoie l'espace créé par la première.
    if exists (select 1 from public.workspaces w where w.id = p_id and w.owner_id = v_user) then
      return p_id;
    end if;
    raise exception 'identifiant indisponible' using errcode = '42501';
  end;

  insert into public.workspace_members (workspace_id, user_id, role, status) values (p_id, v_user, 'owner', 'active');
  insert into public.business_profiles (workspace_id, sector_id, country, city, timezone)
  values (p_id, coalesce(p_sector, 'general'), p_country, v_city, p_timezone);
  return p_id;
end;
$$;

revoke all on function public.setup_workspace(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.setup_workspace(uuid, text, text, text, text, text, text) to authenticated;

comment on function public.setup_workspace(uuid, text, text, text, text, text, text) is
  'Crée un espace, l''adhésion du propriétaire et le profil d''activité ; idempotent sur l''identifiant fourni.';
