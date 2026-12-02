import type { CoreAuditResult } from '@strateo/audit-engine';
import type { Framework } from '@strateo/score-engine';
import { justificationOf } from './describe';
import type { AuditDraft, DraftSource } from './draft';

/** Version du moteur enregistrée avec le score (reproductibilité). */
export const ENGINE_VERSION = 'strateo-core-0.1.0';

export type SaveAuditPayload = Record<string, unknown>;

/** Méthode enregistrée : notation Core → algorithmique ; évaluation humaine → manuelle ; sinon méthode du référentiel. */
function methodOf(framework: Framework, criterionId: string, origin: 'core' | 'assessment' | 'none'): string {
  if (origin === 'core') return 'algorithmic';
  if (origin === 'assessment') return 'manual';
  for (const d of framework.dimensions) {
    const c = d.criteria.find((x) => x.id === criterionId);
    if (c) return c.method;
  }
  return 'algorithmic';
}

/** Charge utile de la fonction SQL save_core_audit (ADR-0021). */
export function toSavePayload(args: {
  auditId: string;
  workspaceId: string;
  draft: AuditDraft;
  sources: readonly DraftSource[];
  result: CoreAuditResult;
  framework: Framework;
  capturedAtIso: string;
}): SaveAuditPayload {
  const { auditId, workspaceId, draft, sources, result, framework, capturedAtIso } = args;
  const s = result.score;
  return {
    id: auditId,
    workspace_id: workspaceId,
    account_id: draft.accountId,
    type: draft.type,
    platform: draft.platform || null,
    period_start: draft.periodStart,
    period_end: draft.periodEnd,
    framework_version: s.frameworkVersion,
    final_status: result.finalStatus,
    sources: sources.map((x) => ({
      id: x.sourceId,
      kind: x.kind,
      provenance: x.provenance.slice(0, 500),
      captured_at: capturedAtIso,
      consent: draft.attested,
    })),
    evidence: sources.map((x) => ({
      id: x.evidenceId,
      source_id: x.sourceId,
      evidence_source: x.evidenceSource,
      confidence: null,
      excerpt: x.excerpt,
    })),
    criteria: result.criteria.map((c) => {
      const method = methodOf(framework, c.criterionId, c.origin);
      return {
        criterion_id: c.criterionId,
        status: c.status,
        score: c.status === 'evaluated' ? c.score : null,
        evidence_ids: c.evidenceIds,
        method,
        justification: justificationOf(c, method)?.slice(0, 2000) || null,
        missing: [...c.missing],
      };
    }),
    dimensions: s.dimensions.map((d) => ({
      dimension_id: d.id,
      weight: d.weight,
      excluded: d.excluded,
      score: d.score,
      coverage: d.coverage,
      evaluated_count: d.evaluatedCount,
      unavailable_count: d.unavailableCount,
      not_applicable_count: d.notApplicableCount,
    })),
    score: {
      platform: s.platform,
      weights_source: s.weightsSource,
      status: s.status,
      global_score: s.globalScore,
      score_level: s.scoreLevel,
      coverage: s.coverage,
      coverage_level: s.coverageLevel,
      reliability: s.reliability,
      engine_version: ENGINE_VERSION,
      config_hash: null,
    },
    recommendations: result.recommendations.recommendations.map((r) => ({
      criterion_id: r.criterionId,
      rule_id: r.ruleId,
      observation: r.title.slice(0, 1000),
      evidence_ids: r.evidenceIds,
      action: r.action.slice(0, 500),
      impact: r.impact,
      urgency: r.urgency,
      ease: r.ease,
      affordability: r.affordability,
      priority: r.priority,
      priority_level: r.priorityLevel,
      priority_override_reason: r.override,
      cost_fcfa: r.costFcfa,
      effort: r.effort,
      kpi: r.kpi.slice(0, 300),
      basis: r.basis,
      reasons: r.reasons,
    })),
  };
}
