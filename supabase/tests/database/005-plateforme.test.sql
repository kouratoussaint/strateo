begin;
select plan(20);

select tests.create_user('a@test.local') as a \gset
select tests.create_user('b@test.local') as b \gset

select tests.authenticate_as(:'a');
select public.create_workspace('Client A', 'client') as ws \gset
insert into public.social_accounts (workspace_id, platform, profile_url) values (:'ws', 'Facebook', 'https://facebook.com/a');

reset role;
insert into public.notifications (user_id, type, title) values (:'a', 'audit_completed', 'Audit terminé'), (:'b', 'report_ready', 'Rapport prêt');

-- Notifications et jetons d'appareil : strictement personnels.
select tests.authenticate_as(:'a');
select is((select count(*)::int from public.notifications), 1, 'A ne voit que ses notifications');
select lives_ok($$ update public.notifications set read_at = now() $$, 'A marque ses notifications comme lues');
select throws_ok($$ update public.notifications set title = 'Modifié' $$, '42501', null, 'contenu de notification non modifiable');
select throws_ok(format($$ insert into public.notifications (user_id, type, title) values (%L, 'task_due', 'x') $$, :'a'), '42501', null, 'notifications créées par le serveur seulement');
select lives_ok($$ insert into public.device_tokens (token, platform) values ('jeton-appareil-A-0001', 'android') $$, 'jeton enregistré');
select throws_ok(format($$ insert into public.device_tokens (user_id, token, platform) values (%L, 'jeton-usurpe-0001', 'web') $$, :'b'), '42501', null, 'jeton pour autrui interdit');
select tests.authenticate_as(:'b');
select is((select count(*)::int from public.device_tokens), 0, 'B ne voit pas les jetons de A');

-- Consentements.
select throws_ok(format($$ insert into public.consent_records (workspace_id, purpose, granted, policy_version) values (%L, 'ai_processing', true, '2026-12') $$, :'ws'),
  '42501', null, 'B ne peut pas consentir pour l''espace de A');
select tests.authenticate_as(:'a');
select is(public.has_consent(:'ws', 'ai_processing'), false, 'sans consentement : IA bloquée');
insert into public.consent_records (workspace_id, purpose, granted, policy_version) values (:'ws', 'ai_processing', true, '2026-12');
select is(public.has_consent(:'ws', 'ai_processing'), true, 'consentement accordé');
insert into public.consent_records (workspace_id, purpose, granted, policy_version) values (:'ws', 'ai_processing', false, '2026-12');
select is(public.has_consent(:'ws', 'ai_processing'), false, 'consentement retiré');

-- Quotas IA : serveur uniquement, jamais de dépassement.
select throws_ok(format($$ select public.consume_ai_quota('workspace', %L, null, 'gemini', 2, 1) $$, :'ws'), '42501', null, 'client : quota inaccessible');
select throws_ok($$ insert into public.analysis_cache (workspace_id, input_hash, provider, model, engine_version, result, expires_at)
  values (gen_random_uuid(), repeat('a', 64), 'core', 'core', '1', '{}', now()) $$, '42501', null, 'client : cache non modifiable');
select tests.authenticate_service();
select results_eq(format($$ select public.consume_ai_quota('workspace', %L, null, 'gemini', 2, 1)
  union all select public.consume_ai_quota('workspace', %L, null, 'gemini', 2, 1)
  union all select public.consume_ai_quota('workspace', %L, null, 'gemini', 2, 1) $$, :'ws', :'ws', :'ws'),
  $$ values (true), (true), (false) $$, 'limite quotidienne respectée');
select is((select used_count from public.usage_quotas where workspace_id = :'ws'), 2, 'consommation exacte');

-- Suppression d'un espace.
select tests.authenticate_as(:'b');
select throws_ok(format($$ select public.delete_workspace(%L, 'Client A') $$, :'ws'), '42501', null, 'B ne peut pas supprimer l''espace de A');
select tests.authenticate_as(:'a');
select throws_ok(format($$ select public.delete_workspace(%L, 'client a') $$, :'ws'), '22023', null, 'confirmation exacte exigée');
select lives_ok(format($$ select public.delete_workspace(%L, 'Client A') $$, :'ws'), 'suppression par le propriétaire');
select is((select status from public.deletion_requests where workspace_id = :'ws'), 'pending_storage', 'purge des fichiers suivie');
reset role;
select is((select count(*)::int from public.social_accounts where workspace_id = :'ws'), 0, 'données effacées en cascade');

select * from finish();
rollback;
