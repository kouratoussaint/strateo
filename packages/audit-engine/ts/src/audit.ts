import { evaluateRules, type CriterionState } from '@strateo/recommendation-engine';
import { computeScore, type CriterionInput, type EvidenceInput, type Framework } from '@strateo/score-engine';
import { deriveFacts } from './facts.ts';
import { scoreCriteria, scopeOf, CORE_SCORING, type CoreScoring } from './scoring.ts';
import { AuditInputError, type AuditData, type CoreAuditResult } from './types.ts';

const PLATFORMS = ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube'];

/**
 * Audit complet en mode Core (sans IA) : faits mesurés → notes de critères → Stratéo Score → recommandations.
 * Les critères hors périmètre du type d'audit sont N/A ; les critères non mesurables restent N/D.
 */
export function runCoreAudit(framework: Framework, data: AuditData, scoring: CoreScoring = CORE_SCORING): CoreAuditResult {
  if (data.platform !== null && !PLATFORMS.includes(data.platform)) throw new AuditInputError(`plateforme inconnue : ${data.platform}`);
  const { facts, sources } = deriveFacts(data);
  for (const a of data.assessments ?? []) {
    const known = sources.get(a.id);
    if (known !== undefined && known.source !== a.source) throw new AuditInputError(`preuve ${a.id} déclarée avec deux sources`);
  }
  const allSources = new Map(sources);
  for (const a of data.assessments ?? []) allSources.set(a.id, a);

  const criteria = scoreCriteria(framework, { type: data.type, platform: data.platform, facts, assessments: data.assessments ?? [] }, scoring);
  const evidenceOf = (id: string): EvidenceInput => {
    const s = allSources.get(id)!;
    return { id, source: s.source, ...(s.confidence != null ? { confidence: s.confidence } : {}) };
  };
  const inputs: CriterionInput[] = criteria.map((c) =>
    c.status === 'evaluated'
      ? { criterionId: c.criterionId, status: 'evaluated', score: c.score, evidence: c.evidenceIds.map(evidenceOf) }
      : { criterionId: c.criterionId, status: c.status, score: null },
  );
  const score = computeScore(framework, inputs, { platform: data.platform });

  const states: Record<string, CriterionState> = {};
  for (const c of criteria) {
    if (c.status !== 'not_applicable') states[c.criterionId] = { status: c.status, score: c.score, evidenceIds: c.evidenceIds };
  }
  // Règles : seulement sur les faits du périmètre (un fait hors périmètre ne doit pas produire de conseil hors sujet).
  const scope = scopeOf(framework, data.type, scoring);
  const recommendations = evaluateRules({
    framework,
    platform: data.platform,
    sector: data.sector,
    criteria: {
      ...states,
      ...Object.fromEntries(criteria.filter((c) => c.status === 'not_applicable').map((c) => [c.criterionId, { status: 'not_applicable' as const, score: null }])),
    },
    facts,
  });
  return {
    type: data.type,
    scope,
    facts,
    criteria,
    score,
    recommendations,
    finalStatus: score.status === 'published' ? 'completed' : 'partial',
  };
}
