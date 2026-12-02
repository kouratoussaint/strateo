import 'package:strateo_audit_engine/strateo_audit_engine.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import 'describe.dart';
import 'draft.dart';

/// Version du moteur enregistrée avec le score (identique au Web).
const engineVersion = 'strateo-core-0.1.0';

String _method(sc.Framework f, String criterionId, String origin) {
  if (origin == 'core') return 'algorithmic';
  if (origin == 'assessment') return 'manual';
  for (final d in f.dimensions) {
    for (final c in d.criteria) {
      if (c.id == criterionId) return c.method.wire;
    }
  }
  return 'algorithmic';
}

String _cut(String s, int max) => s.length > max ? s.substring(0, max) : s;

/// Charge utile de la fonction SQL save_core_audit (ADR-0021), identique à celle du Web.
Map<String, Object?> toSavePayload({
  required String auditId,
  required String workspaceId,
  required AuditDraft draft,
  required List<DraftSource> sources,
  required CoreAuditResult result,
  required sc.Framework framework,
  required String capturedAtIso,
}) {
  final s = result.score;
  return {
    'id': auditId,
    'workspace_id': workspaceId,
    'account_id': draft.accountId,
    'type': draft.type,
    'platform': draft.platform?.label,
    'period_start': draft.periodStart,
    'period_end': draft.periodEnd,
    'framework_version': s.frameworkVersion,
    'final_status': result.finalStatus,
    'sources': [
      for (final x in sources)
        {
          'id': x.sourceId,
          'kind': x.kind,
          'provenance': _cut(x.provenance, 500),
          'captured_at': capturedAtIso,
          'consent': draft.attested,
        },
    ],
    'evidence': [
      for (final x in sources)
        {
          'id': x.evidenceId,
          'source_id': x.sourceId,
          'evidence_source': x.evidenceSource.wire,
          'confidence': null,
          'excerpt': x.excerpt,
        },
    ],
    'criteria': [
      for (final c in result.criteria)
        {
          'criterion_id': c.criterionId,
          'status': c.status,
          'score': c.status == 'evaluated' ? c.score : null,
          'evidence_ids': c.evidenceIds,
          'method': _method(framework, c.criterionId, c.origin),
          'justification': () {
            final text = justificationOf(
              status: c.status,
              origin: c.origin,
              reasons: c.reasons,
              note: c.note,
              missing: c.missing,
              method: _method(framework, c.criterionId, c.origin),
            );
            if (text == null) return null;
            final cut = _cut(text, 2000);
            return cut.isEmpty ? null : cut;
          }(),
          'missing': [...c.missing],
        },
    ],
    'dimensions': [
      for (final d in s.dimensions)
        {
          'dimension_id': d.id,
          'weight': d.weight,
          'excluded': d.excluded,
          'score': d.score,
          'coverage': d.coverage,
          'evaluated_count': d.evaluatedCount,
          'unavailable_count': d.unavailableCount,
          'not_applicable_count': d.notApplicableCount,
        },
    ],
    'score': {
      'platform': s.platform,
      'weights_source': s.weightsSource,
      'status': s.status.wire,
      'global_score': s.globalScore,
      'score_level': s.scoreLevel?.wire,
      'coverage': s.coverage,
      'coverage_level': s.coverageLevel?.wire,
      'reliability': s.reliability,
      'engine_version': engineVersion,
      'config_hash': null,
    },
    'recommendations': [
      for (final r in result.recommendations.recommendations)
        {
          'criterion_id': r.criterionId,
          'rule_id': r.ruleId,
          'observation': _cut(r.title, 1000),
          'evidence_ids': r.evidenceIds,
          'action': _cut(r.action, 500),
          'impact': r.impact,
          'urgency': r.urgency,
          'ease': r.ease,
          'affordability': r.affordability,
          'priority': r.priority,
          'priority_level': r.priorityLevel,
          'priority_override_reason': r.override,
          'cost_fcfa': r.costFcfa,
          'effort': r.effort,
          'kpi': _cut(r.kpi, 300),
          'basis': r.basis,
          'reasons': [
            for (final x in r.reasons)
              {
                'kind': x.kind,
                'subject': x.subject,
                'label': x.label,
                'op': x.op,
                'threshold': x.threshold,
                'actual': x.actual,
                'unit': x.unit,
              },
          ],
        },
    ],
  };
}
