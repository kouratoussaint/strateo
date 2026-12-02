begin;
select plan(12);

select tests.create_user('a@test.local', 'Awa') as a \gset
select tests.create_user('b@test.local') as b \gset
select tests.create_user('v@test.local') as v \gset
select gen_random_uuid() as ws \gset
select gen_random_uuid() as audit \gset
select gen_random_uuid() as other \gset
select gen_random_uuid() as rec \gset
select gen_random_uuid() as plan \gset

select tests.authenticate_as(:'a');
select public.setup_workspace(:'ws', 'Boutique Awa', 'business') is not null;
insert into public.audits (id, workspace_id, type, period_start, period_end, framework_version)
values (:'audit', :'ws', 'profile', '2026-11-01', '2026-11-30', '1.0.0-draft'),
       (:'other', :'ws', 'profile', '2026-10-01', '2026-10-31', '1.0.0-draft');
insert into public.recommendations (id, workspace_id, audit_id, framework_version, source, observation, action, priority_level, effort)
values (:'rec', :'ws', :'audit', '1.0.0-draft', 'manual', 'Bio sans appel à l’action', 'Ajouter un appel à l’action', 'high', 'low');
insert into public.action_plans (id, workspace_id, audit_id, title) values (:'plan', :'ws', :'audit', 'Plan 30 jours');
insert into public.action_tasks (workspace_id, plan_id, recommendation_id, title) values (:'ws', :'plan', :'rec', 'Préciser la bio');
-- Audit terminé : résultats figés, mais suppression complète permise.
update public.audits set status = 'queued' where id = :'audit';
update public.audits set status = 'validating' where id = :'audit';
update public.audits set status = 'preprocessing' where id = :'audit';
update public.audits set status = 'analyzing' where id = :'audit';
update public.audits set status = 'scoring' where id = :'audit';
update public.audits set status = 'generating' where id = :'audit';
update public.audits set status = 'completed' where id = :'audit';
select is((select status from public.audits where id = :'audit'), 'completed', 'audit terminé');

-- Un lecteur ne peut pas supprimer (adhésion ajoutée hors session utilisateur).
reset role;
insert into public.workspace_members (workspace_id, user_id, role) values (:'ws', :'v', 'viewer');
select tests.authenticate_as(:'v');
select throws_ok(format('select public.delete_audit(%L)', :'audit'), '42501', null, 'lecteur : suppression refusée');

-- Un autre utilisateur ne voit pas l'audit : rien n'est supprimé.
select tests.authenticate_as(:'b');
select is(public.delete_audit(:'audit'), false, 'autre utilisateur : audit invisible, rien supprimé');

select tests.authenticate_as(:'a');
select is((select count(*)::int from public.audits where id = :'audit'), 1, 'audit toujours présent');
select is(public.delete_audit(:'audit'), true, 'propriétaire : audit supprimé');
select is((select count(*)::int from public.audits where id = :'audit'), 0, 'audit absent');
select is((select count(*)::int from public.recommendations where audit_id = :'audit'), 0, 'recommandations supprimées');
select is((select count(*)::int from public.action_plans where id = :'plan'), 0, 'plan d''action supprimé');
select is((select count(*)::int from public.action_tasks where plan_id = :'plan'), 0, 'tâches supprimées');
select is((select count(*)::int from public.audits where id = :'other'), 1, 'les autres audits sont conservés');
select is(public.delete_audit(:'audit'), false, 'nouvelle tentative : sans erreur');

select tests.authenticate_anon();
select throws_ok(format('select public.delete_audit(%L)', :'other'), '42501', null, 'anonyme refusé');

select * from finish();
rollback;
