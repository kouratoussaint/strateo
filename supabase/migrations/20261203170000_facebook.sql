-- Connecteur Facebook (ADR-0056). Purement additif : aucune contrainte ni donnée existante n'est retirée.
-- 1. Quotas Facebook : table dédiée, de même forme que connector_quotas (YouTube) ; consume_connector_quota oriente
--    les connecteurs facebook_* vers elle.
create table public.facebook_quotas (
  id uuid primary key default gen_random_uuid(),
  connector text not null check (connector in ('facebook_connect', 'facebook_search', 'facebook_read')),
  scope text not null check (scope in ('global', 'user')),
  user_id uuid references public.profiles (id) on delete cascade,
  period_start date not null,
  limit_count integer not null check (limit_count >= 0),
  used_count integer not null default 0 check (used_count >= 0 and used_count <= limit_count),
  updated_at timestamptz not null default now(),
  check ((scope = 'user') = (user_id is not null))
);
comment on table public.facebook_quotas is
  'Quotas quotidiens des connecteurs Facebook (comptages seulement), réservés au serveur (ADR-0056).';
create unique index facebook_quotas_unique on public.facebook_quotas
  (connector, scope, coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), period_start);
alter table public.facebook_quotas enable row level security;
revoke all on public.facebook_quotas from anon, authenticated;

-- Consommation atomique (inchangée pour YouTube) : false sans rien consommer si la limite du jour (UTC) serait dépassée.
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
  if p_connector like 'facebook\_%' then
    insert into public.facebook_quotas as q (connector, scope, user_id, period_start, limit_count, used_count)
    values (p_connector, p_scope, case when p_scope = 'user' then p_user end,
            (now() at time zone 'utc')::date, p_limit, p_units)
    on conflict (connector, scope, coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), period_start)
    do update set used_count = q.used_count + p_units,
                  limit_count = excluded.limit_count,
                  updated_at = now()
       where q.used_count + p_units <= excluded.limit_count
    returning true into v_ok;
  else
    insert into public.connector_quotas as q (connector, scope, user_id, period_start, limit_count, used_count)
    values (p_connector, p_scope, case when p_scope = 'user' then p_user end,
            (now() at time zone 'utc')::date, p_limit, p_units)
    on conflict (connector, scope, coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), period_start)
    do update set used_count = q.used_count + p_units,
                  limit_count = excluded.limit_count,
                  updated_at = now()
       where q.used_count + p_units <= excluded.limit_count
    returning true into v_ok;
  end if;
  return coalesce(v_ok, false);
end;
$$;
revoke all on function public.consume_connector_quota(text, text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_connector_quota(text, text, uuid, integer, integer) to service_role;

-- 2. Remises de connexion : le jeton d'utilisateur Facebook obtenu au retour de la fenêtre de connexion, chiffré
--    (AES-GCM, clé dérivée du secret de l'application, hors base), conservé 15 minutes au plus pour choisir la Page et
--    lire ses données, puis supprimé. Réservé au serveur : aucune lecture ni écriture depuis les applications.
create table public.facebook_handoffs (
  nonce text primary key check (nonce ~ '^[A-Za-z0-9_-]{32}$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  sealed text not null check (char_length(sealed) between 20 and 4000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at <= created_at + interval '20 minutes')
);
comment on table public.facebook_handoffs is
  'Connexions Facebook en cours (jeton chiffré, 15 minutes au plus), réservées au serveur (ADR-0056).';
create index facebook_handoffs_expires_idx on public.facebook_handoffs (expires_at);

alter table public.facebook_handoffs enable row level security;
-- Aucune politique : ni lecture ni écriture depuis les applications.
revoke all on public.facebook_handoffs from anon, authenticated;

-- Dépôt d'une remise : remplace celle de même identifiant et purge les remises expirées.
create or replace function public.put_facebook_handoff(p_nonce text, p_user uuid, p_sealed text, p_expires_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.facebook_handoffs where expires_at < now();
  insert into public.facebook_handoffs (nonce, user_id, sealed, expires_at)
  values (p_nonce, p_user, p_sealed, p_expires_at)
  on conflict (nonce) do update set sealed = excluded.sealed, expires_at = excluded.expires_at
    where public.facebook_handoffs.user_id = excluded.user_id;
end;
$$;
revoke all on function public.put_facebook_handoff(text, uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.put_facebook_handoff(text, uuid, text, timestamptz) to service_role;
