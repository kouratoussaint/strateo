begin;
select plan(17);

select tests.create_user('a@test.local', 'Awa') as a \gset
select tests.create_user('b@test.local') as b \gset
select gen_random_uuid() as id1 \gset
select gen_random_uuid() as id2 \gset

select tests.authenticate_as(:'a');
select is(public.setup_workspace(:'id1', '  Boutique Awa  ', 'business', 'mode', 'BF', ' Ouagadougou ', 'Africa/Ouagadougou'),
  :'id1'::uuid, 'espace créé avec l''identifiant fourni');
select is((select name from public.workspaces where id = :'id1'), 'Boutique Awa', 'nom nettoyé');
select is((select role from public.workspace_members where workspace_id = :'id1'), 'owner', 'A est propriétaire');
select results_eq(
  format($$ select sector_id, country, city, timezone, currency from public.business_profiles where workspace_id = %L $$, :'id1'),
  $$ values ('mode'::text, 'BF'::text, 'Ouagadougou'::text, 'Africa/Ouagadougou'::text, 'XOF'::text) $$,
  'profil d''activité créé (secteur, pays, ville, fuseau, FCFA)');

-- Idempotence : nouvelle tentative avec le même identifiant.
select is(public.setup_workspace(:'id1', 'Autre nom', 'creator'), :'id1'::uuid, 'nouvelle tentative : même espace renvoyé');
select is((select count(*)::int from public.workspaces), 1, 'aucun doublon');
select is((select name from public.workspaces where id = :'id1'), 'Boutique Awa', 'nouvelle tentative sans modification');

-- Valeurs refusées.
select throws_ok(format($$ select public.setup_workspace(%L, 'X', 'agence') $$, :'id2'), '22023', null, 'type invalide');
select throws_ok(format($$ select public.setup_workspace(%L, '  ', 'client') $$, :'id2'), '22023', null, 'nom vide');
select throws_ok(format($$ select public.setup_workspace(%L, 'X', 'client', 'inconnu') $$, :'id2'), '22023', null, 'secteur inconnu');
select throws_ok(format($$ select public.setup_workspace(%L, 'X', 'client', 'general', 'bf') $$, :'id2'), '22023', null, 'pays invalide');
select throws_ok(format($$ select public.setup_workspace(%L, 'X', 'client', 'general', 'BF', null, 'Mars/Olympus') $$, :'id2'),
  '22023', null, 'fuseau inconnu');
select throws_ok($$ select public.setup_workspace(null, 'X', 'client') $$, '22023', null, 'identifiant requis');
select is((select count(*)::int from public.workspaces), 1, 'aucun espace créé par une demande refusée');

-- B : identifiant de A refusé, données de A invisibles.
select tests.authenticate_as(:'b');
select throws_ok(format($$ select public.setup_workspace(%L, 'Vol', 'client') $$, :'id1'), '42501', null,
  'identifiant d''un autre utilisateur refusé');
select is((select count(*)::int from public.business_profiles), 0, 'B ne voit pas le profil d''activité de A');

select tests.authenticate_anon();
select throws_ok(format($$ select public.setup_workspace(%L, 'X', 'client') $$, :'id2'), '42501', null, 'anonyme refusé');

select * from finish();
rollback;
