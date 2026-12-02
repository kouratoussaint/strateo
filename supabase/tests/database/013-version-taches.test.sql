-- Changement d'état d'une tâche conditionné par sa version (ADR-0032) : la mise à jour faite par les clients
-- (update … where version = <lue> returning version) ne touche aucune ligne si la tâche a changé entre-temps.
begin;
select plan(7);

select tests.create_user('a@test.local', 'Awa') as a \gset
select tests.create_user('b@test.local') as b \gset
select gen_random_uuid() as ws \gset
select gen_random_uuid() as plan \gset
select gen_random_uuid() as t1 \gset

select tests.authenticate_as(:'a');
select public.setup_workspace(:'ws', 'Boutique Awa', 'business') is not null;
select format($$ {"id": %s, "workspace_id": %s, "audit_id": null, "title": "Plan", "horizon_days": 30,
  "tasks": [{"id": %s, "recommendation_id": null, "title": "Publier", "description": null, "priority_level": "medium",
             "due_at": null}]} $$, to_jsonb(:'plan'::text), to_jsonb(:'ws'::text), to_jsonb(:'t1'::text)) as payload \gset
select is(public.create_action_plan(:'payload'::jsonb), :'plan'::uuid, 'plan créé');
select is((select version from public.action_tasks where id = :'t1'), 1, 'tâche créée en version 1');

-- Version lue à jour : modification appliquée, nouvelle version renvoyée.
with u as (
  update public.action_tasks set status = 'in_progress' where id = :'t1' and workspace_id = :'ws' and version = 1
  returning version
) select is((select version from u), 2, 'version lue à jour : modifiée, version 2 renvoyée');

-- Version périmée (modifiée entre-temps) : aucune ligne, état inchangé.
with u as (
  update public.action_tasks set status = 'done' where id = :'t1' and workspace_id = :'ws' and version = 1
  returning version
) select is((select count(*)::int from u), 0, 'version périmée : aucune ligne modifiée');
select is((select status from public.action_tasks where id = :'t1'), 'in_progress', 'état inchangé après un conflit');

-- Un autre utilisateur ne modifie rien, même avec la bonne version.
select tests.authenticate_as(:'b');
with u as (
  update public.action_tasks set status = 'done' where id = :'t1' and version = 2 returning version
) select is((select count(*)::int from u), 0, 'autre utilisateur : aucune ligne modifiée');
select tests.authenticate_as(:'a');
select is((select version from public.action_tasks where id = :'t1'), 2, 'version inchangée');

select * from finish();
rollback;
