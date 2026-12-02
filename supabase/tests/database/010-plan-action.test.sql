begin;
select plan(13);

select tests.create_user('a@test.local', 'Awa') as a \gset
select tests.create_user('b@test.local') as b \gset
select gen_random_uuid() as ws \gset
select gen_random_uuid() as audit \gset
select gen_random_uuid() as rec \gset
select gen_random_uuid() as plan \gset
select gen_random_uuid() as t1 \gset
select gen_random_uuid() as t2 \gset

select tests.authenticate_as(:'a');
select public.setup_workspace(:'ws', 'Boutique Awa', 'business') is not null;
insert into public.audits (id, workspace_id, type, period_start, period_end, framework_version)
values (:'audit', :'ws', 'profile', '2026-11-01', '2026-11-30', '1.0.0-draft');
insert into public.recommendations (id, workspace_id, audit_id, framework_version, source, observation, action, priority_level, effort)
values (:'rec', :'ws', :'audit', '1.0.0-draft', 'manual', 'Bio sans appel à l’action', 'Ajouter un appel à l’action', 'high', 'low');

select format($$ {
  "id": %s, "workspace_id": %s, "audit_id": %s, "title": "Plan d’action 30 jours", "horizon_days": 30,
  "tasks": [
    {"id": %s, "recommendation_id": %s, "title": "Bio sans appel à l’action", "description": "Ajouter un appel à l’action",
     "priority_level": "high", "due_at": "2026-12-16T12:00:00Z"},
    {"id": %s, "recommendation_id": null, "title": "Publier trois fois par semaine", "description": null,
     "priority_level": "medium", "due_at": "2026-12-23T12:00:00Z"}
  ]
} $$, to_jsonb(:'plan'::text), to_jsonb(:'ws'::text), to_jsonb(:'audit'::text), to_jsonb(:'t1'::text),
  to_jsonb(:'rec'::text), to_jsonb(:'t2'::text)) as payload \gset

select is(public.create_action_plan(:'payload'::jsonb), :'plan'::uuid, 'plan créé');
select is((select count(*)::int from public.action_tasks where plan_id = :'plan'), 2, 'tâches créées');
select is((select status from public.recommendations where id = :'rec'), 'accepted', 'recommandation retenue acceptée');
select is((select status from public.action_tasks where id = :'t1'), 'todo', 'tâche à faire par défaut');
select is(public.create_action_plan(:'payload'::jsonb), :'plan'::uuid, 'nouvel envoi : même plan');
select is((select count(*)::int from public.action_plans), 1, 'aucun doublon de plan');
select is((select count(*)::int from public.action_tasks), 2, 'aucun doublon de tâche');

select gen_random_uuid() as plan2 \gset
select replace(replace(replace(:'payload', :'plan', :'plan2'), :'t1', gen_random_uuid()::text), :'t2', :'t1') as payload2 \gset
select throws_ok(format('select public.create_action_plan(%L::jsonb)', :'payload2'), null, null,
  'tâche en double : tout est annulé');
select is((select count(*)::int from public.action_plans where id = :'plan2'), 0, 'aucun plan partiel');
select throws_ok(format('select public.create_action_plan(%L::jsonb)', replace(:'payload', '"tasks": [', '"x": [')),
  '22023', null, 'plan sans tâche refusé');

update public.action_tasks set status = 'done' where id = :'t1';
select isnt((select completed_at from public.action_tasks where id = :'t1'), null, 'tâche terminée horodatée');

select tests.authenticate_as(:'b');
select replace(:'payload', :'plan', gen_random_uuid()::text) as payload3 \gset
select throws_ok(format('select public.create_action_plan(%L::jsonb)', :'payload3'), '42501', null,
  'plan dans l''espace d''un autre utilisateur refusé');

select tests.authenticate_anon();
select throws_ok(format('select public.create_action_plan(%L::jsonb)', :'payload'), '42501', null, 'anonyme refusé');

select * from finish();
rollback;
