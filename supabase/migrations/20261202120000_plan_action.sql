-- Phase 9 : création atomique et idempotente d'un plan d'action à partir des recommandations d'un audit
-- (ADR-0023). SECURITY INVOKER : la RLS s'applique. Additive uniquement.

create or replace function public.create_action_plan(p_plan jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_ws uuid;
  v_audit uuid;
  v_existing uuid;
  v_item jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'authentification requise' using errcode = '42501';
  end if;
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' or jsonb_typeof(coalesce(p_plan -> 'tasks', '[]')) <> 'array' then
    raise exception 'plan invalide' using errcode = '22023';
  end if;
  v_id := (p_plan ->> 'id')::uuid;
  v_ws := (p_plan ->> 'workspace_id')::uuid;
  v_audit := nullif(p_plan ->> 'audit_id', '')::uuid;
  if v_id is null or v_ws is null then
    raise exception 'plan invalide : identifiant et espace requis' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p_plan -> 'tasks', '[]')) = 0 or jsonb_array_length(p_plan -> 'tasks') > 200 then
    raise exception 'un plan contient de 1 à 200 tâches' using errcode = '22023';
  end if;

  -- Idempotence : le même plan renvoyé une seconde fois n'est pas recréé.
  select p.workspace_id into v_existing from public.action_plans p where p.id = v_id;
  if found then
    if v_existing = v_ws then
      return v_id;
    end if;
    raise exception 'identifiant de plan indisponible' using errcode = '42501';
  end if;

  insert into public.action_plans (id, workspace_id, audit_id, title, horizon_days)
  values (v_id, v_ws, v_audit, p_plan ->> 'title', coalesce((p_plan ->> 'horizon_days')::smallint, 30));

  for v_item in select * from jsonb_array_elements(p_plan -> 'tasks') loop
    insert into public.action_tasks (id, workspace_id, plan_id, recommendation_id, title, description, priority_level, due_at)
    values (
      (v_item ->> 'id')::uuid, v_ws, v_id, nullif(v_item ->> 'recommendation_id', '')::uuid, v_item ->> 'title',
      nullif(v_item ->> 'description', ''), v_item ->> 'priority_level', (v_item ->> 'due_at')::timestamptz
    );
  end loop;

  -- Les recommandations retenues passent de « ouverte » à « acceptée ».
  update public.recommendations r
     set status = 'accepted'
   where r.workspace_id = v_ws
     and r.status = 'open'
     and r.id in (
       select (t ->> 'recommendation_id')::uuid
         from jsonb_array_elements(p_plan -> 'tasks') t
        where nullif(t ->> 'recommendation_id', '') is not null
     );
  return v_id;
end;
$$;

revoke all on function public.create_action_plan(jsonb) from public, anon;
grant execute on function public.create_action_plan(jsonb) to authenticated;

comment on function public.create_action_plan(jsonb) is
  'Crée un plan d''action et ses tâches en une transaction ; idempotent ; recommandations retenues acceptées (ADR-0023).';
