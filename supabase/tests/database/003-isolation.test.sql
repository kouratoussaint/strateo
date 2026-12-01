begin;
select plan(21);

select tests.create_user('a@test.local') as a \gset
select tests.create_user('b@test.local') as b \gset

select tests.authenticate_as(:'a');
select public.create_workspace('Client 1', 'client') as ws1 \gset
select public.create_workspace('Client 3', 'client') as ws3 \gset
insert into public.social_accounts (workspace_id, platform, profile_url) values (:'ws1', 'Instagram', 'https://instagram.com/c1') returning id as acc1 \gset
insert into public.social_accounts (workspace_id, platform, profile_url) values (:'ws3', 'Instagram', 'https://instagram.com/c3') returning id as acc3 \gset

select tests.authenticate_as(:'b');
select public.create_workspace('Client 2', 'client') as ws2 \gset
select is((select count(*)::int from public.social_accounts), 0, 'B ne voit aucun profil social de A (IDOR)');
select throws_ok(format($$ insert into public.social_accounts (workspace_id, platform, profile_url) values (%L, 'Facebook', 'https://facebook.com/x') $$, :'ws1'),
  '42501', null, 'B ne peut pas écrire dans l''espace de A');
select results_eq(format($$ with u as (update public.social_accounts set handle = 'pirate' where id = %L returning 1) select count(*)::int from u $$, :'acc1'),
  $$ values (0) $$, 'B ne peut pas modifier un profil de A');
select results_eq(format($$ with d as (delete from public.social_accounts where id = %L returning 1) select count(*)::int from d $$, :'acc1'),
  $$ values (0) $$, 'B ne peut pas supprimer un profil de A');
select throws_ok(format($$ insert into public.social_posts (workspace_id, account_id) values (%L, %L) $$, :'ws2', :'acc1'),
  '23503', null, 'B ne peut pas référencer un profil de A depuis son espace');

-- A est membre de deux espaces : aucune référence croisée ni déplacement possible.
select tests.authenticate_as(:'a');
select throws_ok(format($$ insert into public.social_posts (workspace_id, account_id) values (%L, %L) $$, :'ws1', :'acc3'),
  '23503', null, 'publication de l''espace 1 rattachée à un profil de l''espace 3 refusée');
select throws_ok(format($$ update public.social_accounts set workspace_id = %L where id = %L $$, :'ws3', :'acc1'),
  '42501', null, 'une donnée ne change jamais d''espace');

-- Métriques : N/D autorisé, valeurs négatives refusées.
select lives_ok(format($$ insert into public.account_metrics (workspace_id, account_id, period_start, period_end, metric_key, value, unit)
  values (%L, %L, '2026-11-01', '2026-11-30', 'reach', null, 'count') $$, :'ws1', :'acc1'), 'métrique N/D (null) acceptée');
select throws_ok(format($$ insert into public.account_metrics (workspace_id, account_id, period_start, period_end, metric_key, value, unit)
  values (%L, %L, '2026-11-01', '2026-11-30', 'followers', -5, 'count') $$, :'ws1', :'acc1'), '23514', null, 'valeur négative refusée');
select throws_ok(format($$ insert into public.account_metrics (workspace_id, account_id, period_start, period_end, metric_key, value, unit)
  values (%L, %L, '2026-11-30', '2026-11-01', 'likes', 3, 'count') $$, :'ws1', :'acc1'), '23514', null, 'période inversée refusée');

-- Imports et marque.
select throws_ok(format($$ insert into public.data_imports (workspace_id, kind, origin, storage_key) values (%L, 'csv', 'upload', %L) $$, :'ws1', :'ws3' || '/x.csv'),
  '23514', null, 'clé de stockage hors de l''espace refusée');
select lives_ok(format($$ insert into public.data_imports (workspace_id, kind, origin, status) values (%L, 'manual', 'manual_entry', 'validated') $$, :'ws1'),
  'saisie manuelle validée');
select is((select validated_by from public.data_imports where workspace_id = :'ws1'), :'a'::uuid, 'validation tracée (auteur)');
select throws_ok(format($$ insert into public.brand_kits (workspace_id, palette) values (%L, '["rouge"]') $$, :'ws1'),
  '23514', null, 'palette invalide refusée');
select lives_ok(format($$ insert into public.brand_kits (workspace_id, palette, fonts) values (%L, '["#041B3D", "#59DFBE"]', '["Inter"]') $$, :'ws1'),
  'palette valide acceptée');

-- Résultats de critères : règles du Stratéo Score en base.
insert into public.audits (workspace_id, account_id, type, platform, period_start, period_end, framework_version)
  values (:'ws1', :'acc1', 'full', 'Instagram', '2026-11-01', '2026-11-30', '1.0.0-draft') returning id as audit1 \gset
insert into public.audits (workspace_id, type, period_start, period_end, framework_version)
  values (:'ws3', 'profile', '2026-11-01', '2026-11-30', '1.0.0-draft') returning id as audit3 \gset
insert into public.audit_sources (workspace_id, audit_id, kind, provenance) values (:'ws1', :'audit1', 'manual_entry', 'Saisie du client') returning id as src1 \gset
insert into public.audit_sources (workspace_id, audit_id, kind, provenance) values (:'ws3', :'audit3', 'manual_entry', 'Saisie') returning id as src3 \gset
insert into public.audit_evidence (workspace_id, audit_id, source_id, evidence_source, excerpt) values (:'ws1', :'audit1', :'src1', 'manual_entry', 'Bio') returning id as ev1 \gset
insert into public.audit_evidence (workspace_id, audit_id, source_id, evidence_source) values (:'ws3', :'audit3', :'src3', 'manual_entry') returning id as ev3 \gset

select throws_ok(format($$ insert into public.criterion_results (workspace_id, audit_id, framework_version, criterion_id, status, score, method)
  values (%L, %L, '1.0.0-draft', 'PROFILE_004', 'evaluated', 50, 'manual') $$, :'ws1', :'audit1'), '23514', null, 'critère évalué sans preuve refusé');
select throws_ok(format($$ insert into public.criterion_results (workspace_id, audit_id, framework_version, criterion_id, status, score, method)
  values (%L, %L, '1.0.0-draft', 'PROFILE_004', 'unavailable', 0, 'manual') $$, :'ws1', :'audit1'), '23514', null, 'N/D noté 0 refusé');
select throws_ok(format($$ insert into public.criterion_results (workspace_id, audit_id, framework_version, criterion_id, status, score, evidence_ids, method)
  values (%L, %L, '1.0.0-draft', 'PROFILE_004', 'evaluated', 50, array[%L]::uuid[], 'manual') $$, :'ws1', :'audit1', :'ev3'),
  '23503', null, 'preuve d''un autre audit refusée');
select throws_ok(format($$ insert into public.criterion_results (workspace_id, audit_id, framework_version, criterion_id, status, method)
  values (%L, %L, '1.0.0-draft', 'PROFILE_999', 'unavailable', 'manual') $$, :'ws1', :'audit1'), '23503', null, 'critère inconnu refusé');
select lives_ok(format($$ insert into public.criterion_results (workspace_id, audit_id, framework_version, criterion_id, status, score, evidence_ids, method, justification)
  values (%L, %L, '1.0.0-draft', 'PROFILE_004', 'evaluated', 50, array[%L]::uuid[], 'manual', 'Activité peu précise') $$, :'ws1', :'audit1', :'ev1'),
  'résultat valide accepté');

select tests.authenticate_as(:'b');
select is((select count(*)::int from public.criterion_results), 0, 'B ne voit aucun résultat de A');

select * from finish();
rollback;
