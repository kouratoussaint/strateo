begin;
select plan(20);

select tests.create_user('a@test.local') as a \gset
select tests.authenticate_as(:'a');
select public.create_workspace('Client', 'client') as ws \gset

select throws_ok(format($$ insert into public.audits (workspace_id, type, period_start, period_end, framework_version, status)
  values (%L, 'full', '2026-11-01', '2026-11-30', '1.0.0-draft', 'completed') $$, :'ws'), '22023', null, 'un audit naît à l''état draft');
insert into public.audits (workspace_id, type, period_start, period_end, framework_version)
  values (:'ws', 'full', '2026-11-01', '2026-11-30', '1.0.0-draft') returning id as audit \gset

select throws_ok(format($$ update public.audits set status = 'completed' where id = %L $$, :'audit'), '22023', null, 'saut d''étape interdit');
update public.audits set status = 'queued' where id = :'audit';
select isnt((select started_at from public.audits where id = :'audit'), null, 'début horodaté');
update public.audits set status = 'validating' where id = :'audit';
update public.audits set status = 'preprocessing' where id = :'audit';
update public.audits set status = 'analyzing' where id = :'audit';

-- Tâches : bail atomique, tentatives bornées, idempotence.
insert into public.audit_jobs (workspace_id, audit_id, stage, idempotency_key, max_attempts)
  values (:'ws', :'audit', 'analyzing', 'audit-analyse-001', 2) returning id as job \gset
select throws_ok(format($$ insert into public.audit_jobs (workspace_id, audit_id, stage, idempotency_key) values (%L, %L, 'analyzing', 'audit-analyse-001') $$, :'ws', :'audit'),
  '23505', null, 'clé d''idempotence unique');
select is((select attempt from public.claim_audit_job(:'job', 60)), 1::smallint, 'première réservation');
select is((select id from public.claim_audit_job(:'job', 60)), null, 'bail actif : pas de double exécution');
reset role;
update public.audit_jobs set lease_until = now() - interval '1 second' where id = :'job';
select tests.authenticate_as(:'a');
select is((select attempt from public.claim_audit_job(:'job', 60)), 2::smallint, 'reprise après expiration du bail');
reset role;
update public.audit_jobs set lease_until = now() - interval '1 second' where id = :'job';
select tests.authenticate_as(:'a');
select is((select id from public.claim_audit_job(:'job', 60)), null, 'tentatives épuisées');
select throws_ok(format($$ select public.claim_audit_job(%L, 2) $$, :'job'), '22023', null, 'bail trop court refusé');

-- Score : cohérence et champ réservé au serveur.
select throws_ok(format($$ insert into public.audit_scores (workspace_id, audit_id, framework_version, weights_source, status, global_score, score_level, coverage, coverage_level, engine_version)
  values (%L, %L, '1.0.0-draft', 'general', 'insufficient_coverage', 70, 'good', 30, 'insufficient', 'ts-0.1.0') $$, :'ws', :'audit'),
  '23514', null, 'score non publiable si couverture insuffisante');
select throws_ok(format($$ insert into public.audit_scores (workspace_id, audit_id, framework_version, weights_source, status, engine_version, server_verified_at)
  values (%L, %L, '1.0.0-draft', 'general', 'unavailable', 'ts-0.1.0', now()) $$, :'ws', :'audit'),
  '42501', null, 'vérification serveur non falsifiable par le client');
select lives_ok(format($$ insert into public.audit_scores (workspace_id, audit_id, framework_version, platform, weights_source, status, global_score, score_level, coverage, coverage_level, reliability, engine_version)
  values (%L, %L, '1.0.0-draft', 'Instagram', 'platform', 'partial', 57.5, 'needs_improvement', 62, 'acceptable', 0.83, 'ts-0.1.0') $$, :'ws', :'audit'),
  'score partiel enregistré');

update public.audits set status = 'scoring' where id = :'audit';
update public.audits set status = 'generating' where id = :'audit';
update public.audits set status = 'completed' where id = :'audit';
select isnt((select completed_at from public.audits where id = :'audit'), null, 'fin horodatée');

-- Audit terminé : résultats figés, paramètres immuables, suppression d'historique permise.
select throws_ok(format($$ update public.audit_scores set global_score = 99 where audit_id = %L $$, :'audit'), '42501', null, 'score figé');
select throws_ok(format($$ update public.audits set period_end = '2026-12-31' where id = %L $$, :'audit'), '42501', null, 'période figée');
select throws_ok(format($$ update public.audits set status = 'draft' where id = %L $$, :'audit'), '22023', null, 'pas de retour arrière');

-- Plan d'action.
insert into public.action_plans (workspace_id, audit_id, title) values (:'ws', :'audit', 'Plan 30 jours') returning id as plan \gset
insert into public.action_tasks (workspace_id, plan_id, title) values (:'ws', :'plan', 'Préciser la biographie') returning id as task \gset
update public.action_tasks set status = 'done' where id = :'task';
select isnt((select completed_at from public.action_tasks where id = :'task'), null, 'tâche terminée horodatée');
update public.action_tasks set status = 'todo' where id = :'task';
select is((select completed_at from public.action_tasks where id = :'task'), null, 'réouverture efface la date');

select lives_ok(format($$ delete from public.audits where id = %L $$, :'audit'), 'suppression d''un audit de l''historique');
select is((select count(*)::int from public.audit_scores), 0, 'données de l''audit supprimées en cascade');

select * from finish();
rollback;
