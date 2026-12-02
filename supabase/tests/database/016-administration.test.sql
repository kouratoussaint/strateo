-- Administration (ADR-0038) : réservée aux personnes désignées, vue d'ensemble sans donnée personnelle, réglages
-- validés et journalisés, aucune auto-désignation.
begin;
select plan(24);

select tests.create_user('admin@test.local', 'Admin') as admin \gset
select tests.create_user('awa@test.local', 'Awa') as awa \gset
select gen_random_uuid() as ws \gset

-- Désignation côté serveur (propriétaire) ; un modèle d'IA de référence.
insert into public.platform_admins (user_id, note) values (:'admin', 'propriétaire');
insert into public.ai_models (id, provider, model, enabled, reuses_customer_data, daily_limit)
values ('gemini-test', 'gemini', 'gemini-test', false, false, 0);

select tests.authenticate_as(:'awa');
select public.setup_workspace(:'ws', 'Boutique Awa', 'business') is not null;

-- Personne non désignée : rien.
select is(public.is_platform_admin(), false, 'non désignée : pas administratrice');
select throws_ok($$ select public.admin_overview() $$, '42501', null, 'vue d''ensemble refusée');
select throws_ok($$ select public.admin_set_feature_flag('client.portal', true) $$, '42501', null, 'drapeau refusé');
select throws_ok($$ select public.admin_set_ai_model('gemini-test', true, 10) $$, '42501', null, 'quota refusé');
select throws_ok($$ select public.admin_set_versions('{"web_min": "1.0.0"}') $$, '42501', null, 'versions refusées');
select throws_ok(format($$ insert into public.platform_admins (user_id) values (%L) $$, :'awa'), '42501', null,
  'aucune auto-désignation');
select throws_ok($$ select count(*) from public.platform_admins $$, '42501', null, 'liste des administrateurs invisible');

-- Personne désignée.
select tests.authenticate_as(:'admin');
select is(public.is_platform_admin(), true, 'désignée : administratrice');
select public.admin_overview() as overview \gset
select ok((:'overview'::jsonb #>> '{users,total}')::int >= 2, 'comptage des comptes');
select is((:'overview'::jsonb #>> '{workspaces,by_type,business}')::int >= 1, true, 'espaces actifs par type');
select is(:'overview'::jsonb #>> '{audits,unfinished}', '0', 'aucun audit inachevé');
select ok(
  jsonb_path_exists(:'overview'::jsonb, '$.flags[*] ? (@.key == "ai.generative" && @.enabled == false)'),
  'drapeaux listés (IA générative désactivée)'
);
select ok(
  jsonb_path_exists(:'overview'::jsonb, '$.ai.models[*] ? (@.id == "gemini-test" && @.daily_limit == 0)'),
  'modèles et quotas listés'
);
select ok(:'overview' !~* '(awa@test\.local|admin@test\.local|Boutique Awa)', 'aucune donnée personnelle ni nom d''espace');

-- Réglages validés et journalisés.
select public.admin_set_feature_flag('client.portal', true);
select is((select enabled from public.feature_flags where key = 'client.portal'), true, 'drapeau activé');
select throws_ok($$ select public.admin_set_feature_flag('inconnu', true) $$, 'P0002', null, 'drapeau inconnu refusé');
select public.admin_set_ai_model('gemini-test', true, 50);
select is((select (enabled, daily_limit)::text from public.ai_models where id = 'gemini-test'), '(t,50)', 'quota et activation');
select throws_ok($$ select public.admin_set_ai_model('gemini-test', true, -1) $$, '22023', null, 'quota négatif refusé');
select public.admin_set_versions('{"android_min": "1.0.0", "android_latest": "1.2.0", "web_min": null}');
select is(
  (select value from public.app_settings where key = 'app.versions'),
  '{"android_min": "1.0.0", "android_latest": "1.2.0"}'::jsonb,
  'versions enregistrées (valeurs vides retirées)'
);
select throws_ok($$ select public.admin_set_versions('{"android_min": "1.0"}') $$, '22023', null, 'version mal formée refusée');
select throws_ok($$ select public.admin_set_versions('{"ios_min": "1.0.0"}') $$, '22023', null, 'clé inconnue refusée');

-- Versions publiques : lues par toute personne connectée (invitation à mettre à jour).
select tests.authenticate_as(:'awa');
select is((select value ->> 'android_min' from public.app_settings where key = 'app.versions'), '1.0.0', 'versions lisibles par les applications');

select tests.authenticate_service();
select is(
  (select array_agg(event order by event) from public.security_logs where user_id = :'admin'::uuid),
  array['admin.ai_model', 'admin.feature_flag', 'admin.versions'],
  'chaque modification journalisée'
);

select tests.authenticate_anon();
select throws_ok($$ select public.admin_overview() $$, '42501', null, 'sans connexion : refusé');

select * from finish();
rollback;
