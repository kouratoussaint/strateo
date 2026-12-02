-- Connecteurs officiels (ADR-0048) : quotas réservés au serveur, limite quotidienne respectée par personne et au total.
begin;
select plan(9);

select tests.create_user('awa@test.local', 'Awa') as awa \gset
select tests.create_user('ali@test.local', 'Ali') as ali \gset

-- Application : ni table ni fonction accessibles.
select tests.authenticate_as(:'awa');
select throws_ok(format($$ select public.consume_connector_quota('youtube_search', 'user', %L, 5, 1) $$, :'awa'), '42501', null,
  'client : quota inaccessible');
select throws_ok($$ select count(*) from public.connector_quotas $$, '42501', null, 'client : quotas invisibles');
select ok(not has_function_privilege('authenticated', 'public.consume_connector_quota(text, text, uuid, integer, integer)', 'execute'),
  'aucun droit d''exécution pour les comptes');

-- Serveur : limite par personne, indépendante d'une personne à l'autre, et limite globale.
select tests.authenticate_service();
select results_eq(format($$ select public.consume_connector_quota('youtube_search', 'user', %L, 2, 1)
  union all select public.consume_connector_quota('youtube_search', 'user', %L, 2, 1)
  union all select public.consume_connector_quota('youtube_search', 'user', %L, 2, 1) $$, :'awa', :'awa', :'awa'),
  $$ values (true), (true), (false) $$, 'limite quotidienne par personne respectée');
select is(public.consume_connector_quota('youtube_search', 'user', :'ali', 2, 1), true, 'autre personne : quota distinct');
select is(public.consume_connector_quota('youtube_read', 'user', :'awa', 2, 1), true, 'autre connecteur : quota distinct');
select results_eq($$ select public.consume_connector_quota('youtube_search', 'global', null, 3, 2)
  union all select public.consume_connector_quota('youtube_search', 'global', null, 3, 2) $$,
  $$ values (true), (false) $$, 'limite globale : jamais dépassée, rien consommé en cas de refus');
select is((select used_count from public.connector_quotas where scope = 'global' and connector = 'youtube_search'), 2,
  'consommation exacte');
select throws_ok($$ select public.consume_connector_quota('youtube_search', 'global', null, 3, 0) $$, '22023', null,
  'unités invalides refusées');

select * from finish();
rollback;
