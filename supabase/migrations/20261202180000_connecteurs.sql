-- Connecteurs officiels (ADR-0048) : quotas quotidiens des appels aux API des réseaux (YouTube Data API d'abord),
-- consommés atomiquement par l'Edge Function social-search avec la clé secret. Aucune donnée de réseau n'est stockée ici.
create table public.connector_quotas (
  id uuid primary key default gen_random_uuid(),
  connector text not null check (connector in ('youtube_search', 'youtube_read')),
  scope text not null check (scope in ('global', 'user')),
  user_id uuid references public.profiles (id) on delete cascade,
  period_start date not null,
  limit_count integer not null check (limit_count >= 0),
  used_count integer not null default 0 check (used_count >= 0 and used_count <= limit_count),
  updated_at timestamptz not null default now(),
  check ((scope = 'user') = (user_id is not null))
);
comment on table public.connector_quotas is
  'Quotas quotidiens des connecteurs officiels (comptages seulement), réservés au serveur.';
create unique index connector_quotas_unique on public.connector_quotas
  (connector, scope, coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), period_start);

alter table public.connector_quotas enable row level security;
-- Aucune politique : ni lecture ni écriture depuis les applications.
revoke all on public.connector_quotas from anon, authenticated;

-- Consommation atomique : false sans rien consommer si la limite du jour (UTC) serait dépassée.
create or replace function public.consume_connector_quota(
  p_connector text, p_scope text, p_user uuid, p_limit integer, p_units integer default 1)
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
  insert into public.connector_quotas as q (connector, scope, user_id, period_start, limit_count, used_count)
  values (p_connector, p_scope, case when p_scope = 'user' then p_user end,
          (now() at time zone 'utc')::date, p_limit, p_units)
  on conflict (connector, scope, coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), period_start)
  do update set used_count = q.used_count + p_units,
                limit_count = excluded.limit_count,
                updated_at = now()
     where q.used_count + p_units <= excluded.limit_count
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$$;
revoke all on function public.consume_connector_quota(text, text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_connector_quota(text, text, uuid, integer, integer) to service_role;
