begin;
select plan(24);

select tests.create_user('a@test.local', 'Awa') as a \gset
select tests.create_user('b@test.local') as b \gset

select is((select display_name from public.profiles where id = :'a'), 'Awa', 'profil créé à l''inscription');

select tests.authenticate_as(:'a');
select public.create_workspace('Maison Lysa', 'client') as ws \gset
select is((select count(*)::int from public.workspaces), 1, 'A voit son espace');
select is((select role from public.workspace_members where workspace_id = :'ws'), 'owner', 'A est propriétaire');
select throws_ok($$ select public.create_workspace('X', 'agence') $$, '22023', null, 'type d''espace invalide refusé');
select throws_ok($$ select public.create_workspace('   ', 'client') $$, '22023', null, 'nom vide refusé');
select throws_ok(format($$ insert into public.workspaces (owner_id, name, type) values (%L, 'Direct', 'client') $$, :'a'),
  '42501', null, 'insertion directe d''espace interdite');
select throws_ok(format($$ update public.workspace_members set role = 'manager' where workspace_id = %L $$, :'ws'),
  '42501', null, 'modification de rôle interdite');
select throws_ok(format($$ update public.workspaces set owner_id = %L where id = %L $$, :'b', :'ws'),
  '42501', null, 'changement de propriétaire interdit');
select throws_ok(format($$ update public.workspaces set type = 'prospect' where id = %L $$, :'ws'),
  '42501', null, 'changement de type direct interdit');
select lives_ok(format($$ update public.workspaces set name = 'Maison Lysa SARL' where id = %L $$, :'ws'), 'renommage autorisé');
select is((select version from public.workspaces where id = :'ws'), 2, 'version de synchronisation incrémentée');

-- Utilisateur B : aucun accès à l'espace de A.
select tests.authenticate_as(:'b');
select is((select count(*)::int from public.workspaces), 0, 'B ne voit aucun espace de A');
select is((select count(*)::int from public.workspace_members), 0, 'B ne voit aucune adhésion de A');
select is((select count(*)::int from public.profiles), 1, 'B ne voit que son profil');
select throws_ok(format($$ insert into public.workspace_members (workspace_id, user_id, role) values (%L, %L, 'owner') $$, :'ws', :'b'),
  '42501', null, 'auto-attribution de rôle impossible');
select throws_ok(format($$ select public.set_workspace_archived(%L, true) $$, :'ws'), '42501', null, 'B ne peut pas archiver');
select throws_ok(format($$ select public.convert_prospect_to_client(%L) $$, :'ws'), '42501', null, 'B ne peut pas convertir');
select results_eq(format($$ with u as (update public.workspaces set name = 'Piratage' where id = %L returning 1) select count(*)::int from u $$, :'ws'),
  $$ values (0) $$, 'B ne peut pas renommer l''espace de A');

-- Prospect → client et archivage.
select tests.authenticate_as(:'a');
select public.create_workspace('Prospect Kaya', 'prospect') as prospect \gset
select lives_ok(format($$ select public.convert_prospect_to_client(%L) $$, :'prospect'), 'conversion prospect → client');
select is((select type from public.workspaces where id = :'prospect'), 'client', 'type converti');
select throws_ok(format($$ select public.convert_prospect_to_client(%L) $$, :'prospect'), '22023', null, 'double conversion refusée');
select lives_ok(format($$ select public.set_workspace_archived(%L, true) $$, :'prospect'), 'archivage par le propriétaire');
select throws_ok(format($$ insert into public.social_accounts (workspace_id, platform, profile_url) values (%L, 'Facebook', 'https://facebook.com/kaya') $$, :'prospect'),
  '42501', null, 'espace archivé en lecture seule');

-- Anonyme.
select tests.authenticate_anon();
select throws_ok($$ select count(*) from public.workspaces $$, '42501', null, 'anonyme : aucune lecture');

select * from finish();
rollback;
