import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { executedSql, isDestructive } from './check-destructive-sql.mjs';

test('opérations destructrices exécutées par la migration : signalées', () => {
  assert.ok(isDestructive('drop table public.x;'));
  assert.ok(isDestructive('ALTER TABLE t DROP COLUMN c;'));
  assert.ok(isDestructive('alter table t drop constraint c;'));
  assert.ok(isDestructive('truncate public.x;'));
  assert.ok(isDestructive('TRUNCATE TABLE x;'));
  // Prudence : une chaîne peut porter du SQL dynamique, elle reste analysée.
  assert.ok(isDestructive("do $$ begin execute 'delete from public.x'; end $$;"));
  assert.ok(isDestructive('delete from public.x where true;'));
  assert.ok(isDestructive('do $$ begin delete from public.x; end $$;'));
  assert.ok(isDestructive('do $body$ begin execute format($f$drop table %I$f$, t); end $body$;'));
  assert.ok(isDestructive('create function f() returns void as $$ select 1 $$ language sql;\ndelete from public.x;'));
});

test('corps de fonctions, commentaires et chaînes : ignorés', () => {
  assert.ok(!isDestructive('create or replace function public.f() returns void language plpgsql as $$\nbegin\n  delete from public.x;\nend;\n$$;'));
  assert.ok(!isDestructive('create procedure p() language sql as $p$ truncate public.x $p$;'));
  assert.ok(!isDestructive('-- drop table x\nselect 1;'));
  assert.ok(!isDestructive('/* delete from x */ select 1;'));
  assert.ok(!isDestructive('revoke insert, update, delete, truncate, references on public.x from anon;'));
  assert.ok(!isDestructive("execute format('revoke truncate, references, trigger on public.%I from authenticated', t);"));
  assert.ok(!isDestructive('create table t (id int); create index t_idx on t (id);'));
  assert.equal(executedSql('create function f() as $$ delete from x $$; select 1;'), 'create function f() as $$$$; select 1;');
});

test('migrations du dépôt : seules les opérations réellement destructrices seraient bloquées', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const flagged = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .filter((f) => isDestructive(readFileSync(new URL(f, dir), 'utf8')));
  // Aucune migration existante ne supprime de données ni d'objets à l'exécution.
  assert.deepEqual(flagged, []);
});
