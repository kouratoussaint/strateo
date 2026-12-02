-- Nom de marque du kit (ADR-0054) : facultatif, 1 à 120 caractères.
begin;
select plan(4);
select tests.create_user('a@test.local') as a \gset
select tests.authenticate_as(:'a');
select public.create_workspace('Maison Lysa — pagnes tissés', 'client') as ws \gset
select lives_ok(format($$insert into public.brand_kits (workspace_id, brand_name) values (%L, 'Maison Lysa')$$, :'ws'), 'nom de marque enregistré');
select is((select brand_name from public.brand_kits where workspace_id = :'ws'), 'Maison Lysa', 'nom de marque relu');
select throws_ok(format($$update public.brand_kits set brand_name = '   ' where workspace_id = %L$$, :'ws'), '23514', null, 'nom vide refusé');
select lives_ok(format($$update public.brand_kits set brand_name = null where workspace_id = %L$$, :'ws'), 'nom de marque facultatif');
select * from finish();
rollback;
