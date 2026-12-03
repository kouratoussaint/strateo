-- Connecteur Facebook (ADR-0056) : remises réservées au serveur, durée bornée, quotas Facebook acceptés.
begin;
select plan(11);
select tests.create_user('a@test.local') as a \gset
select has_table('public', 'facebook_handoffs', 'table des remises');
select ok((select relrowsecurity from pg_class where oid = 'public.facebook_handoffs'::regclass), 'RLS activée');
select is(has_table_privilege('authenticated', 'public.facebook_handoffs', 'select'), false, 'aucune lecture par les applications');
select is(has_function_privilege('authenticated', 'public.put_facebook_handoff(text, uuid, text, timestamptz)', 'execute'), false,
  'dépôt réservé au serveur');
select lives_ok(format($$select public.put_facebook_handoff('%s', %L, '%s', now() + interval '15 minutes')$$,
  repeat('a', 32), :'a', repeat('x', 40)), 'dépôt par le serveur');
select throws_ok(format($$insert into public.facebook_handoffs (nonce, user_id, sealed, expires_at)
  values ('%s', %L, '%s', now() + interval '2 hours')$$, repeat('b', 32), :'a', repeat('x', 40)), '23514', null,
  'durée de vie bornée');
select ok(public.consume_connector_quota('facebook_read', 'global', null, 5, 1), 'quota Facebook accepté');
select is((select used_count from public.facebook_quotas where connector = 'facebook_read' and scope = 'global'), 1,
  'consommé dans la table Facebook');
select ok(not public.consume_connector_quota('facebook_read', 'global', null, 1, 1), 'limite du jour respectée');
select ok(public.consume_connector_quota('youtube_read', 'global', null, 5, 1), 'YouTube inchangé');
select throws_ok($$select public.consume_connector_quota('twitter_read', 'global', null, 5, 1)$$, '23514', null,
  'connecteur inconnu refusé');
select * from finish();
rollback;
