-- Phase 9 : notifications (ADR-0037). Rappels des tâches à échéance créés à la demande des applications (aucune tâche
-- planifiée côté serveur, aucun service tiers) et audits enregistrés après une reconnexion. Les personnes lisent,
-- marquent comme lues et suppriment leurs notifications (politiques existantes) ; seules ces fonctions en créent,
-- toujours pour la personne connectée. Additive uniquement.

alter table public.notifications
  add column dedupe_key text check (dedupe_key is null or char_length(dedupe_key) between 1 and 200),
  add column dismissed_at timestamptz;
create unique index notifications_dedupe_idx on public.notifications (user_id, dedupe_key);
-- Retirer une notification la masque sans l'effacer : un rappel retiré n'est pas recréé tant que l'échéance ne change pas.
grant update (dismissed_at) on public.notifications to authenticated;

comment on column public.notifications.dedupe_key is
  'Clé d''unicité par personne : un rappel par tâche et par échéance, un avis par audit synchronisé.';
comment on column public.notifications.dismissed_at is
  'Retirée par la personne (masquée, effacée 30 jours plus tard) : un rappel retiré n''est pas recréé.';

-- Rappels des tâches et nombre de notifications non lues. Tâches ouvertes d'un plan actif, dans un espace actif dont
-- la personne est membre, non attribuées ou attribuées à elle, échues depuis 7 jours au plus ou à échéance le
-- lendemain au plus tard (jour local du fuseau de l'espace, UTC s'il est inconnu). Minimisation : notifications
-- retirées depuis plus de 30 jours et lues depuis plus de 90 jours effacées.
create or replace function public.refresh_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_unread integer;
begin
  if v_user is null then
    raise exception 'authentification requise' using errcode = '42501';
  end if;

  insert into public.notifications (user_id, workspace_id, type, title, body, data, dedupe_key)
  select v_user, c.workspace_id, 'task_due',
    left('Tâche à échéance : ' || btrim(c.title), 200),
    left(format('%s · plan « %s » · échéance le %s', c.ws_name, c.plan_title, to_char(c.due_day, 'DD/MM/YYYY')), 1000),
    jsonb_build_object('workspace_id', c.workspace_id, 'plan_id', c.plan_id, 'task_id', c.task_id, 'due_date', c.due_day),
    format('task_due:%s:%s', c.task_id, c.due_day)
  from (
    select t.id as task_id, t.workspace_id, t.plan_id, t.title, w.name as ws_name, p.title as plan_title,
      (t.due_at at time zone coalesce(z.name, 'UTC'))::date as due_day,
      (now() at time zone coalesce(z.name, 'UTC'))::date as today
    from public.action_tasks t
    join public.action_plans p on p.workspace_id = t.workspace_id and p.id = t.plan_id
    join public.workspaces w on w.id = t.workspace_id
    left join public.business_profiles bp on bp.workspace_id = w.id
    left join pg_catalog.pg_timezone_names z on z.name = bp.timezone
    where w.status = 'active'
      and p.status = 'active'
      and t.status in ('todo', 'in_progress')
      and t.due_at is not null
      and (t.assignee_id is null or t.assignee_id = v_user)
      and private.is_member(t.workspace_id)
  ) c
  where c.due_day between c.today - 7 and c.today + 1
  order by c.due_day, c.task_id
  limit 100
  on conflict (user_id, dedupe_key) do nothing;

  delete from public.notifications
  where user_id = v_user
    and ((dismissed_at is not null and dismissed_at < now() - interval '30 days')
      or (read_at is not null and read_at < now() - interval '90 days'));

  select count(*)::integer into v_unread
  from public.notifications where user_id = v_user and read_at is null and dismissed_at is null;
  return v_unread;
end;
$$;

revoke all on function public.refresh_notifications() from public, anon;
grant execute on function public.refresh_notifications() to authenticated;
comment on function public.refresh_notifications() is
  'Crée les rappels des tâches à échéance de la personne connectée (sans doublon) et renvoie ses notifications non lues et non retirées (ADR-0037).';

-- Avis « audit enregistré après reconnexion » : appelé par l'application quand sa file d'attente a envoyé des audits
-- analysés hors connexion. Un avis par audit (terminé ou partiel, d'un espace dont la personne est membre).
create or replace function public.record_synced_audits(p_audits uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_count integer;
begin
  if v_user is null then
    raise exception 'authentification requise' using errcode = '42501';
  end if;
  if p_audits is null or cardinality(p_audits) = 0 then
    return 0;
  end if;
  if cardinality(p_audits) > 100 then
    raise exception 'trop d''audits' using errcode = '54000';
  end if;

  insert into public.notifications (user_id, workspace_id, type, title, body, data, dedupe_key)
  select v_user, a.workspace_id, 'sync_completed',
    left('Audit enregistré après reconnexion : ' || w.name, 200),
    format('%s · période du %s au %s',
      case a.type
        when 'full' then 'Audit complet'
        when 'profile' then 'Profil'
        when 'visual' then 'Visuel'
        when 'text' then 'Textes et légendes'
        when 'performance' then 'Performances'
        when 'creative_ad' then 'Publicité créative'
        when 'prospect' then 'Prospect (données publiques)'
        else 'Audit'
      end,
      to_char(a.period_start, 'DD/MM/YYYY'), to_char(a.period_end, 'DD/MM/YYYY')),
    jsonb_build_object('workspace_id', a.workspace_id, 'audit_id', a.id),
    format('audit_synced:%s', a.id)
  from public.audits a
  join public.workspaces w on w.id = a.workspace_id
  where a.id = any(p_audits)
    and a.status in ('completed', 'partial')
    and private.is_member(a.workspace_id)
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.record_synced_audits(uuid[]) from public, anon;
grant execute on function public.record_synced_audits(uuid[]) to authenticated;
comment on function public.record_synced_audits(uuid[]) is
  'Avis « audit enregistré après reconnexion » pour la personne connectée, un par audit (ADR-0037).';
