begin;
select plan(7);

select tests.create_user('a@test.local') as a \gset
select tests.create_user('b@test.local') as b \gset

select is((select public from storage.buckets where id = 'workspace-files'), false, 'bucket privé');

select tests.authenticate_as(:'a');
select public.create_workspace('Client A', 'client') as ws \gset
select tests.authenticate_as(:'b');
select public.create_workspace('Client B', 'client') as wsb \gset

select tests.authenticate_as(:'a');
select lives_ok(format($$ insert into storage.objects (bucket_id, name) values ('workspace-files', %L) $$, :'ws' || '/imports/stats.csv'),
  'A dépose un fichier dans son espace');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('workspace-files', %L) $$, :'wsb' || '/intrus.csv'),
  '42501', null, 'A ne peut pas déposer dans l''espace de B');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('workspace-files', 'sans-espace.csv') $$,
  '42501', null, 'chemin sans espace refusé');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('workspace-files', '../etc/passwd') $$,
  '42501', null, 'chemin malformé refusé');
select is((select count(*)::int from storage.objects where bucket_id = 'workspace-files'), 1, 'A voit son fichier');

select tests.authenticate_as(:'b');
select is((select count(*)::int from storage.objects where bucket_id = 'workspace-files'), 0, 'B ne voit pas les fichiers de A');

select * from finish();
rollback;
