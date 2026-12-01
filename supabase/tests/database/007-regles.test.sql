begin;
select plan(9);

select ok((select count(*) from public.recommendation_rules where framework_version = '1.0.0-draft') >= 150,
  'au moins 150 règles de recommandation');
select is_empty($$
  select id from public.recommendation_rules
  where framework_version = '1.0.0-draft' and (condition is null or basis is null or effort is null or priority_inputs is null)
$$, 'toutes les règles sont structurées (condition, base, effort, priorité)');
select is_empty($$
  select c.id from public.audit_criteria c
  where c.framework_version = '1.0.0-draft'
    and not exists (select 1 from public.recommendation_rules r where r.framework_version = c.framework_version and r.criterion_id = c.id)
$$, 'chaque critère a au moins une règle');
select is_empty($$
  select id from public.recommendation_rules
  where framework_version = '1.0.0-draft' and requires_evidence <> (basis <> 'missing_data')
$$, 'preuve exigée sauf pour les règles de données manquantes');

select throws_ok($$
  update public.recommendation_rules set priority_inputs = '{"impact": 120, "urgency": 1, "ease": 1, "affordability": 1}'
  where framework_version = '1.0.0-draft' and id = 'REC_001'
$$, '23514', null, 'entrée de priorité hors de 0–100 refusée');
select throws_ok($$
  update public.recommendation_rules set priority_inputs = '{"impact": 50, "urgency": 50, "ease": 50}'
  where framework_version = '1.0.0-draft' and id = 'REC_001'
$$, '23514', null, 'entrée de priorité incomplète refusée');
select throws_ok($$
  update public.recommendation_rules set requires_evidence = false where framework_version = '1.0.0-draft' and id = 'REC_001'
$$, '23514', null, 'une règle fondée sur une observation exige une preuve');
select throws_ok($$
  update public.recommendation_rules set platforms = array['Snapchat'] where framework_version = '1.0.0-draft' and id = 'REC_001'
$$, '23514', null, 'plateforme inconnue refusée');

select tests.authenticate_as(tests.create_user('lecteur-regles@example.com'));
select ok((select count(*) from public.recommendation_rules) >= 150, 'règles lisibles par un utilisateur authentifié');
select * from finish();
rollback;
