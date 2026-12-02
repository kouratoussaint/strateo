begin;
select plan(16);

select tests.create_user('a@test.local', 'Awa') as a \gset
select tests.create_user('b@test.local') as b \gset
select gen_random_uuid() as ws \gset
select gen_random_uuid() as audit \gset
select gen_random_uuid() as src \gset
select gen_random_uuid() as ev \gset

select tests.authenticate_as(:'a');
select public.setup_workspace(:'ws', 'Boutique Awa', 'business', 'mode') is not null;

-- Charge utile minimale mais complète : un critère évalué avec preuve, un N/D, une dimension, un score, un conseil.
select format($$ {
  "id": %s, "workspace_id": %s, "account_id": null, "type": "profile", "platform": "Instagram",
  "period_start": "2026-11-01", "period_end": "2026-11-30", "framework_version": "1.0.0-draft",
  "final_status": "partial",
  "sources": [{"id": %s, "kind": "manual_entry", "provenance": "Saisie du profil", "captured_at": "2026-12-02T10:00:00Z"}],
  "evidence": [{"id": %s, "source_id": %s, "evidence_source": "manual_entry", "confidence": null, "excerpt": "Bio : Pagnes tissés"}],
  "criteria": [
    {"criterion_id": "PROFILE_004", "status": "evaluated", "score": 75, "evidence_ids": [%s], "method": "algorithmic",
     "justification": "Bio présente", "missing": []},
    {"criterion_id": "PROFILE_001", "status": "unavailable", "score": null, "evidence_ids": [], "method": "algorithmic",
     "justification": null, "missing": ["profile.name"]}
  ],
  "dimensions": [{"dimension_id": "profile", "weight": 20, "excluded": false, "score": 75, "coverage": 12.5,
    "evaluated_count": 1, "unavailable_count": 1, "not_applicable_count": 6}],
  "score": {"platform": "Instagram", "weights_source": "platform", "status": "insufficient_coverage", "global_score": null,
    "score_level": null, "coverage": 2.5, "coverage_level": "insufficient", "reliability": 0.85, "engine_version": "core-1",
    "config_hash": null},
  "recommendations": [{"criterion_id": "PROFILE_004", "rule_id": "REC_001", "observation": "Bio sans appel à l’action",
    "evidence_ids": [%s], "action": "Ajouter un appel à l’action dans la bio", "impact": 80, "urgency": 60, "ease": 90,
    "affordability": 100, "priority": 78, "priority_level": "high", "priority_override_reason": null, "cost_fcfa": 0,
    "effort": "low", "kpi": "Clics vers WhatsApp", "basis": "observation", "reasons": []}]
} $$, to_jsonb(:'audit'::text), to_jsonb(:'ws'::text), to_jsonb(:'src'::text), to_jsonb(:'ev'::text),
  to_jsonb(:'src'::text), to_jsonb(:'ev'::text), to_jsonb(:'ev'::text)) as payload \gset

select is(public.save_core_audit(:'payload'::jsonb), :'audit'::uuid, 'audit enregistré');
select is((select status from public.audits where id = :'audit'), 'partial', 'état final du pipeline');
select ok((select started_at is not null and completed_at is not null from public.audits where id = :'audit'),
  'dates de début et de fin renseignées par les transitions');
select is((select count(*)::int from public.criterion_results where audit_id = :'audit'), 2, 'notes de critères');
select is((select score from public.criterion_results where audit_id = :'audit' and criterion_id = 'PROFILE_001'), null::numeric,
  'N/D conservé (jamais 0)');
select is((select count(*)::int from public.dimension_results where audit_id = :'audit'), 1, 'résultats de dimension');
select is((select status from public.audit_scores where audit_id = :'audit'), 'insufficient_coverage', 'score enregistré');
select ok((select server_verified_at is null from public.audit_scores where audit_id = :'audit'),
  'vérification serveur non renseignée par le client');
select is((select count(*)::int from public.recommendations where audit_id = :'audit'), 1, 'recommandation enregistrée');

-- Idempotence et résultats figés.
select is(public.save_core_audit(:'payload'::jsonb), :'audit'::uuid, 'nouvel envoi : même audit');
select is((select count(*)::int from public.audits), 1, 'aucun doublon');
select throws_ok(format($$ update public.criterion_results set score = 100 where audit_id = %L $$, :'audit'),
  '42501', null, 'résultats figés après la fin');

-- Atomicité : une preuve étrangère à l'audit annule tout.
select gen_random_uuid() as audit2 \gset
select replace(replace(:'payload', :'audit', :'audit2'), :'ev' || '"]', gen_random_uuid()::text || '"]') as payload2 \gset
select throws_ok(format('select public.save_core_audit(%L::jsonb)', :'payload2'), null, null,
  'preuve inconnue : enregistrement refusé');
select is((select count(*)::int from public.audits where id = :'audit2'), 0, 'rien n''est conservé après un refus');

-- B : aucun accès à l'espace de A.
select tests.authenticate_as(:'b');
select replace(:'payload', :'audit', gen_random_uuid()::text) as payload3 \gset
select throws_ok(format('select public.save_core_audit(%L::jsonb)', :'payload3'), '42501', null,
  'écriture dans l''espace d''un autre utilisateur refusée');

select tests.authenticate_anon();
select throws_ok(format('select public.save_core_audit(%L::jsonb)', :'payload'), '42501', null, 'anonyme refusé');

select * from finish();
rollback;
