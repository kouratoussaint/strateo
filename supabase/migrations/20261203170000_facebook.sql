-- Connecteur Facebook (ADR-0056). Non destructif.
-- 1. Quotas : trois connecteurs Facebook en plus de YouTube.
alter table public.connector_quotas drop constraint connector_quotas_connector_check;
alter table public.connector_quotas add constraint connector_quotas_connector_check
  check (connector in ('youtube_search', 'youtube_read', 'facebook_connect', 'facebook_search', 'facebook_read'));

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
