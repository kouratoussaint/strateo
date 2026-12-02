begin;
select plan(14);

select tests.create_user('a@test.local', 'Awa') as a \gset
select tests.create_user('b@test.local', 'Bintou') as b \gset
select gen_random_uuid() as ws_a \gset
select gen_random_uuid() as ws_a2 \gset
select gen_random_uuid() as ws_b \gset

select tests.authenticate_as(:'a');
select public.setup_workspace(:'ws_a', 'Boutique Awa', 'business') is not null;
select public.setup_workspace(:'ws_a2', 'Client Kadi', 'client') is not null;
select tests.authenticate_as(:'b');
select public.setup_workspace(:'ws_b', 'Boutique Bintou', 'business') is not null;

-- A est collaboratrice dans l'espace de B (adhésion ajoutée hors session utilisateur).
reset role;
insert into public.workspace_members (workspace_id, user_id, role) values (:'ws_b', :'a', 'collaborator');

select tests.authenticate_as(:'a');
select throws_ok($$ select public.delete_my_account('supprimer') $$, '22023', null, 'confirmation exacte exigée');
select throws_ok($$ select public.delete_my_account(null) $$, '22023', null, 'confirmation absente refusée');
select lives_ok($$ select public.delete_my_account('SUPPRIMER') $$, 'suppression du compte');

reset role;
select is((select count(*)::int from auth.users where id = :'a'), 0, 'identifiants supprimés');
select is((select count(*)::int from public.profiles where id = :'a'), 0, 'profil supprimé');
select is((select count(*)::int from public.workspaces where id in (:'ws_a', :'ws_a2')), 0, 'espaces de A supprimés');
select is((select count(*)::int from public.workspace_members where user_id = :'a'), 0, 'adhésions de A retirées');
select is((select count(*)::int from public.workspaces where id = :'ws_b'), 1, 'espace de B conservé');
select is((select count(*)::int from public.workspace_members where workspace_id = :'ws_b'), 1, 'B reste seule membre de son espace');
select is((select count(*)::int from public.deletion_requests where scope = 'workspace' and workspace_id in (:'ws_a', :'ws_a2')), 2,
  'purge des fichiers des espaces suivie');
select is((select count(*)::int from public.deletion_requests where scope = 'account'), 1, 'suppression du compte tracée');
select is((select count(*)::int from public.security_logs where event = 'account.deleted'), 1, 'événement de sécurité minimal');

select tests.authenticate_anon();
select throws_ok($$ select public.delete_my_account('SUPPRIMER') $$, '42501', null, 'anonyme refusé');

select tests.authenticate_as(:'b');
select is((select count(*)::int from public.workspaces), 1, 'B voit toujours son espace');

select * from finish();
rollback;
