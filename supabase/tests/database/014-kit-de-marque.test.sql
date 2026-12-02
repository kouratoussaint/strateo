-- Kit de marque (ADR-0033) : logo du client dans brand_kits (gestionnaires de l'espace), logo du préparateur dans
-- profile_logos (titulaire du compte seulement), PNG en base64 de taille bornée.
begin;
select plan(15);

select tests.create_user('a@test.local', 'Awa') as a \gset
select tests.create_user('b@test.local', 'Bintou') as b \gset
select gen_random_uuid() as ws \gset
select 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' as png \gset
select repeat('ab', 32) as sha \gset

select tests.authenticate_as(:'a');
select public.setup_workspace(:'ws', 'Boutique Awa', 'business') is not null;

-- Kit du client : palette, polices, logo.
select lives_ok(format($$
  insert into public.brand_kits (workspace_id, palette, fonts, notes, logo_png, logo_sha256)
  values (%L, '["#041B3D", "#59DFBE"]', '["Inter"]', 'Ton chaleureux', %L, %L)
  on conflict (workspace_id) do update set logo_png = excluded.logo_png, logo_sha256 = excluded.logo_sha256 $$,
  :'ws', :'png', :'sha'), 'kit de marque enregistré avec un logo PNG');
select is((select logo_sha256 from public.brand_kits where workspace_id = :'ws'), :'sha', 'logo relu');
select throws_ok(format($$ update public.brand_kits set logo_png = %L where workspace_id = %L $$,
  '/9j/4AAQSkZJRgABAQAAAQABAAD', :'ws'), '23514', null, 'JPEG refusé : PNG seulement');
select throws_ok(format($$ update public.brand_kits set logo_png = %L where workspace_id = %L $$,
  'iVBORw0KGgo' || repeat('A', 273068), :'ws'), '23514', null, 'logo trop lourd refusé');
select throws_ok(format($$ update public.brand_kits set logo_sha256 = null where workspace_id = %L $$, :'ws'),
  '23514', null, 'logo sans empreinte refusé');
select lives_ok(format($$ update public.brand_kits set logo_png = null, logo_sha256 = null where workspace_id = %L $$,
  :'ws'), 'logo retiré');

-- Logo du préparateur.
select lives_ok(format($$ insert into public.profile_logos (user_id, logo_png, logo_sha256) values (%L, %L, %L) $$,
  :'a', :'png', :'sha'), 'logo du préparateur enregistré');
select lives_ok(format($$ update public.profile_logos set logo_sha256 = %L where user_id = %L $$, repeat('cd', 32), :'a'),
  'logo du préparateur remplacé');
select is((select version from public.profile_logos where user_id = :'a'), 2, 'version incrémentée');
select throws_ok(format($$ insert into public.profile_logos (user_id, logo_png, logo_sha256) values (%L, %L, %L) $$,
  :'b', :'png', :'sha'), '42501', null, 'logo au nom d''un autre compte refusé');

-- Isolation : un autre compte ne voit ni ne modifie rien.
select tests.authenticate_as(:'b');
select is((select count(*)::int from public.profile_logos), 0, 'logo d''un autre compte invisible');
select is((select count(*)::int from public.brand_kits), 0, 'kit d''un autre espace invisible');
update public.profile_logos set logo_sha256 = repeat('ef', 32) where user_id = :'a';
select tests.authenticate_as(:'a');
select is((select logo_sha256 from public.profile_logos where user_id = :'a'), repeat('cd', 32),
  'modification par un autre compte sans effet');

select tests.authenticate_anon();
select throws_ok('select * from public.profile_logos', '42501', null, 'anonyme refusé');

-- Suppression du compte : logo du préparateur supprimé avec lui.
select tests.authenticate_as(:'a');
select public.delete_my_account('SUPPRIMER');
reset role;
select is((select count(*)::int from public.profile_logos where user_id = :'a'), 0, 'logo supprimé avec le compte');

select * from finish();
rollback;
