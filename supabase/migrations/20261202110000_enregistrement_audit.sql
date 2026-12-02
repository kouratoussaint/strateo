-- Phase 9 : enregistrement atomique et idempotent d'un audit Core calculé sur l'appareil (ADR-0021).
-- Le moteur déterministe (packages/audit-engine) produit faits, notes, score et recommandations ; cette fonction
-- les enregistre en une seule transaction en suivant les transitions réelles du pipeline (draft → … → completed
-- ou partial). SECURITY INVOKER : la RLS s'applique (écriture réservée aux membres autorisés de l'espace).
-- Additive uniquement.

create or replace function public.save_core_audit(p_audit jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_ws uuid;
  v_fw text;
  v_status text;
  v_final text;
  v_existing record;
  v_item jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'authentification requise' using errcode = '42501';
  end if;
  if p_audit is null or jsonb_typeof(p_audit) <> 'object' or pg_column_size(p_audit) > 2000000 then
    raise exception 'audit invalide' using errcode = '22023';
  end if;
  v_id := (p_audit ->> 'id')::uuid;
  v_ws := (p_audit ->> 'workspace_id')::uuid;
  v_fw := p_audit ->> 'framework_version';
  v_final := p_audit ->> 'final_status';
  if v_id is null or v_ws is null or v_fw is null or v_final not in ('completed', 'partial') then
    raise exception 'audit invalide : identifiant, espace, référentiel et état final requis' using errcode = '22023';
  end if;
  foreach v_status in array array['sources', 'evidence', 'criteria', 'dimensions', 'recommendations'] loop
    if jsonb_typeof(coalesce(p_audit -> v_status, '[]'::jsonb)) <> 'array' then
      raise exception 'audit invalide : % doit être une liste', v_status using errcode = '22023';
    end if;
  end loop;
  if jsonb_array_length(coalesce(p_audit -> 'criteria', '[]')) > 200
     or jsonb_array_length(coalesce(p_audit -> 'evidence', '[]')) > 2000
     or jsonb_array_length(coalesce(p_audit -> 'recommendations', '[]')) > 500 then
    raise exception 'audit trop volumineux' using errcode = '54000';
  end if;
  if jsonb_typeof(p_audit -> 'score') <> 'object' then
    raise exception 'audit invalide : score requis' using errcode = '22023';
  end if;

  -- Idempotence : un audit déjà enregistré (même identifiant, même espace) est renvoyé tel quel.
  select a.workspace_id, a.status into v_existing from public.audits a where a.id = v_id;
  if found then
    if v_existing.workspace_id = v_ws and v_existing.status in ('completed', 'partial') then
      return v_id;
    end if;
    raise exception 'identifiant d''audit indisponible' using errcode = '42501';
  end if;

  insert into public.audits (id, workspace_id, account_id, type, platform, period_start, period_end, mode, framework_version)
  values (
    v_id, v_ws, nullif(p_audit ->> 'account_id', '')::uuid, p_audit ->> 'type', nullif(p_audit ->> 'platform', ''),
    (p_audit ->> 'period_start')::date, (p_audit ->> 'period_end')::date, 'core', v_fw
  );
  foreach v_status in array array['queued', 'validating', 'preprocessing'] loop
    update public.audits set status = v_status where id = v_id;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_audit -> 'sources', '[]')) loop
    insert into public.audit_sources (id, workspace_id, audit_id, import_id, kind, provenance, captured_at, consent)
    values (
      (v_item ->> 'id')::uuid, v_ws, v_id, nullif(v_item ->> 'import_id', '')::uuid, v_item ->> 'kind',
      v_item ->> 'provenance', (v_item ->> 'captured_at')::timestamptz, coalesce((v_item ->> 'consent')::boolean, false)
    );
  end loop;
  for v_item in select * from jsonb_array_elements(coalesce(p_audit -> 'evidence', '[]')) loop
    insert into public.audit_evidence (id, workspace_id, audit_id, source_id, evidence_source, confidence, excerpt)
    values (
      (v_item ->> 'id')::uuid, v_ws, v_id, (v_item ->> 'source_id')::uuid, v_item ->> 'evidence_source',
      (v_item ->> 'confidence')::numeric, nullif(left(v_item ->> 'excerpt', 1000), '')
    );
  end loop;

  update public.audits set status = 'analyzing' where id = v_id;
  update public.audits set status = 'scoring' where id = v_id;

  for v_item in select * from jsonb_array_elements(coalesce(p_audit -> 'criteria', '[]')) loop
    insert into public.criterion_results (workspace_id, audit_id, framework_version, criterion_id, status, score,
      evidence_ids, method, justification, missing)
    values (
      v_ws, v_id, v_fw, v_item ->> 'criterion_id', v_item ->> 'status', (v_item ->> 'score')::numeric,
      coalesce(array(select jsonb_array_elements_text(v_item -> 'evidence_ids'))::uuid[], '{}'),
      v_item ->> 'method', nullif(left(v_item ->> 'justification', 2000), ''),
      coalesce(array(select jsonb_array_elements_text(v_item -> 'missing')), '{}')
    );
  end loop;
  for v_item in select * from jsonb_array_elements(coalesce(p_audit -> 'dimensions', '[]')) loop
    insert into public.dimension_results (workspace_id, audit_id, framework_version, dimension_id, weight, excluded,
      score, coverage, evaluated_count, unavailable_count, not_applicable_count)
    values (
      v_ws, v_id, v_fw, v_item ->> 'dimension_id', (v_item ->> 'weight')::numeric, (v_item ->> 'excluded')::boolean,
      (v_item ->> 'score')::numeric, (v_item ->> 'coverage')::numeric, (v_item ->> 'evaluated_count')::smallint,
      (v_item ->> 'unavailable_count')::smallint, (v_item ->> 'not_applicable_count')::smallint
    );
  end loop;
  v_item := p_audit -> 'score';
  insert into public.audit_scores (workspace_id, audit_id, framework_version, platform, weights_source, status,
    global_score, score_level, coverage, coverage_level, reliability, engine_version, config_hash)
  values (
    v_ws, v_id, v_fw, nullif(v_item ->> 'platform', ''), v_item ->> 'weights_source', v_item ->> 'status',
    (v_item ->> 'global_score')::numeric, v_item ->> 'score_level', (v_item ->> 'coverage')::numeric,
    v_item ->> 'coverage_level', (v_item ->> 'reliability')::numeric, v_item ->> 'engine_version',
    nullif(v_item ->> 'config_hash', '')
  );

  update public.audits set status = 'generating' where id = v_id;
  for v_item in select * from jsonb_array_elements(coalesce(p_audit -> 'recommendations', '[]')) loop
    insert into public.recommendations (workspace_id, audit_id, framework_version, criterion_id, rule_id, source,
      observation, evidence_ids, action, impact, urgency, ease, affordability, priority, priority_level,
      priority_override_reason, cost_fcfa, effort, kpi, basis, reasons)
    values (
      v_ws, v_id, v_fw, v_item ->> 'criterion_id', v_item ->> 'rule_id', 'rule', v_item ->> 'observation',
      coalesce(array(select jsonb_array_elements_text(v_item -> 'evidence_ids'))::uuid[], '{}'),
      v_item ->> 'action', (v_item ->> 'impact')::numeric, (v_item ->> 'urgency')::numeric, (v_item ->> 'ease')::numeric,
      (v_item ->> 'affordability')::numeric, (v_item ->> 'priority')::numeric, v_item ->> 'priority_level',
      nullif(v_item ->> 'priority_override_reason', ''), (v_item ->> 'cost_fcfa')::bigint, v_item ->> 'effort',
      nullif(left(v_item ->> 'kpi', 300), ''), v_item ->> 'basis', coalesce(v_item -> 'reasons', '[]')
    );
  end loop;

  update public.audits set status = v_final where id = v_id;
  return v_id;
end;
$$;

revoke all on function public.save_core_audit(jsonb) from public, anon;
grant execute on function public.save_core_audit(jsonb) to authenticated;

comment on function public.save_core_audit(jsonb) is
  'Enregistre un audit Core calculé sur l''appareil, en une transaction, en suivant le pipeline ; idempotent (ADR-0021).';
