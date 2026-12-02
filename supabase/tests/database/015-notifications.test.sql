-- Notifications (ADR-0037) : rappels des tâches à échéance créés à la demande, sans doublon, pour la seule personne
-- connectée ; avis d'audit synchronisé ; minimisation ; droits.
begin;
select plan(23);

select tests.create_user('a@test.local', 'Awa') as a \gset
select tests.create_user('b@test.local') as b \gset
select gen_random_uuid() as ws \gset
select gen_random_uuid() as plan \gset
select gen_random_uuid() as t1 \gset
select gen_random_uuid() as t2 \gset
select gen_random_uuid() as t3 \gset
select gen_random_uuid() as t4 \gset
select gen_random_uuid() as t5 \gset
select gen_random_uuid() as t6 \gset
select gen_random_uuid() as t7 \gset
select gen_random_uuid() as audit \gset
select gen_random_uuid() as draft \gset

select tests.authenticate_as(:'a');
select public.setup_workspace(:'ws', 'Boutique Awa', 'business') is not null;
-- Échéances relatives à maintenant (fuseau de l'espace : Africa/Ouagadougou, UTC+0).
select format($$ {"id": %s, "workspace_id": %s, "audit_id": null, "title": "Plan 30 jours", "horizon_days": 30, "tasks": [
  {"id": %s, "recommendation_id": null, "title": "Publier aujourd'hui", "description": null, "priority_level": "high", "due_at": %s},
  {"id": %s, "recommendation_id": null, "title": "Plus tard", "description": null, "priority_level": "low", "due_at": %s},
  {"id": %s, "recommendation_id": null, "title": "En retard", "description": null, "priority_level": "medium", "due_at": %s},
  {"id": %s, "recommendation_id": null, "title": "Trop ancienne", "description": null, "priority_level": "low", "due_at": %s},
  {"id": %s, "recommendation_id": null, "title": "Demain", "description": null, "priority_level": "medium", "due_at": %s},
  {"id": %s, "recommendation_id": null, "title": "Déjà faite", "description": null, "priority_level": "low", "due_at": %s},
  {"id": %s, "recommendation_id": null, "title": "Sans échéance", "description": null, "priority_level": "low", "due_at": null}
]} $$,
  to_jsonb(:'plan'::text), to_jsonb(:'ws'::text),
  to_jsonb(:'t1'::text), to_jsonb(now()::text),
  to_jsonb(:'t2'::text), to_jsonb((now() + interval '10 days')::text),
  to_jsonb(:'t3'::text), to_jsonb((now() - interval '3 days')::text),
  to_jsonb(:'t4'::text), to_jsonb((now() - interval '10 days')::text),
  to_jsonb(:'t5'::text), to_jsonb((now() + interval '1 day')::text),
  to_jsonb(:'t6'::text), to_jsonb(now()::text),
  to_jsonb(:'t7'::text)) as payload \gset
select is(public.create_action_plan(:'payload'::jsonb), :'plan'::uuid, 'plan créé avec ses tâches');
update public.action_tasks set status = 'done' where id = :'t6';

select is(public.refresh_notifications(), 3, 'rappels : échue aujourd''hui, en retard de 3 jours, à échéance demain');
select is(public.refresh_notifications(), 3, 'second appel : aucun doublon');
select set_eq(
  $$ select (data ->> 'task_id')::uuid from public.notifications where type = 'task_due' $$,
  format('values (%L::uuid), (%L::uuid), (%L::uuid)', :'t1', :'t3', :'t5'),
  'tâches rappelées : ni lointaine, ni trop ancienne, ni terminée, ni sans échéance'
);
select is(
  (select title from public.notifications where data ->> 'task_id' = :'t1'),
  'Tâche à échéance : Publier aujourd''hui',
  'titre du rappel'
);
select is(
  (select dedupe_key from public.notifications where data ->> 'task_id' = :'t3'),
  format('task_due:%s:%s', :'t3', (now() - interval '3 days')::date),
  'clé d''unicité : tâche et jour d''échéance'
);
select matches(
  (select body from public.notifications where data ->> 'task_id' = :'t1'),
  '^Boutique Awa · plan « Plan 30 jours » · échéance le \d{2}/\d{2}/\d{4}$',
  'texte du rappel : espace, plan, échéance'
);

-- Lecture : marquée comme lue, elle n'est plus comptée ; une échéance repoussée produit un nouveau rappel.
update public.notifications set read_at = now() where data ->> 'task_id' = :'t1';
select is(public.refresh_notifications(), 2, 'notification lue : non comptée');
update public.action_tasks set due_at = now() where id = :'t2';
select is(public.refresh_notifications(), 3, 'échéance avancée à aujourd''hui : nouveau rappel');
-- Retirée : masquée, non comptée et non recréée ; l'effacement direct reste possible.
update public.notifications set dismissed_at = now() where data ->> 'task_id' = :'t5';
select is(public.refresh_notifications(), 2, 'rappel retiré : non compté et non recréé');
select is((select count(*)::int from public.notifications where data ->> 'task_id' = :'t5'), 1, 'rappel retiré : conservé masqué');
with d as (delete from public.notifications where data ->> 'task_id' = :'t1' returning 1)
select is((select count(*)::int from d), 1, 'effacement par la personne permis');

-- Audit synchronisé : un avis par audit terminé, pour un espace dont la personne est membre.
insert into public.audits (id, workspace_id, type, period_start, period_end, framework_version)
values (:'audit', :'ws', 'visual', '2026-11-01', '2026-11-30', '1.0.0-draft'),
       (:'draft', :'ws', 'profile', '2026-11-01', '2026-11-30', '1.0.0-draft');
update public.audits set status = 'queued' where id = :'audit';
update public.audits set status = 'validating' where id = :'audit';
update public.audits set status = 'preprocessing' where id = :'audit';
update public.audits set status = 'analyzing' where id = :'audit';
update public.audits set status = 'scoring' where id = :'audit';
update public.audits set status = 'generating' where id = :'audit';
update public.audits set status = 'completed' where id = :'audit';
select is(public.record_synced_audits(array[:'audit'::uuid, :'draft'::uuid]), 1, 'audit terminé : un avis ; brouillon : aucun');
select is(public.record_synced_audits(array[:'audit'::uuid]), 0, 'avis déjà créé : aucun doublon');
select is(
  (select title || ' | ' || body from public.notifications where type = 'sync_completed'),
  'Audit enregistré après reconnexion : Boutique Awa | Visuel · période du 01/11/2026 au 30/11/2026',
  'texte de l''avis'
);
select is(public.record_synced_audits('{}'::uuid[]), 0, 'liste vide : rien');

-- Une autre personne ne voit, ne modifie et ne crée rien pour cet espace.
select tests.authenticate_as(:'b');
select is(public.refresh_notifications(), 0, 'autre personne : aucun rappel');
select is((select count(*)::int from public.notifications), 0, 'autre personne : aucune notification visible');
with u as (update public.notifications set read_at = now() where user_id = :'a'::uuid returning 1)
select is((select count(*)::int from u), 0, 'autre personne : aucune modification');
select is(public.record_synced_audits(array[:'audit'::uuid]), 0, 'autre personne : aucun avis pour l''audit d''un autre espace');
select throws_ok(
  format($$ insert into public.notifications (user_id, type, title) values (%L, 'task_due', 'x') $$, :'b'),
  '42501', null, 'création directe refusée aux applications'
);

-- Minimisation : notification lue depuis plus de 90 jours retirée au rappel suivant.
select tests.authenticate_service();
insert into public.notifications (user_id, type, title, read_at, dismissed_at, created_at)
values (:'a', 'report_ready', 'Ancienne', now() - interval '100 days', null, now() - interval '120 days'),
       (:'a', 'report_ready', 'Retirée', null, now() - interval '40 days', now() - interval '45 days'),
       (:'a', 'report_ready', 'Récente', now() - interval '10 days', now() - interval '5 days', now() - interval '12 days');
select tests.authenticate_as(:'a');
select public.refresh_notifications();
select set_eq(
  $$ select title from public.notifications where type = 'report_ready' $$,
  $$ values ('Récente') $$,
  'effacées : lue depuis plus de 90 jours, retirée depuis plus de 30 jours'
);

select tests.authenticate_anon();
select throws_ok($$ select public.refresh_notifications() $$, '42501', null, 'sans connexion : refusé');

select * from finish();
rollback;
