import { evaluateCondition, type Condition, type CriterionState, type FactValue } from '@strateo/recommendation-engine';
import type { Framework } from '@strateo/score-engine';
import { SCORING_JSON } from './data.g.ts';
import { AuditInputError, type Assessment, type AuditType, type CriterionEvaluation } from './types.ts';

export interface ScoringBand {
  readonly when: Condition;
  readonly score: 0 | 25 | 50 | 75 | 100;
}

export interface ScoringSpec {
  readonly criterion: string;
  readonly basis: string;
  readonly bands: readonly ScoringBand[];
  readonly not_applicable_platforms?: readonly string[];
  readonly note?: string;
}

export interface Scope {
  readonly dimensions: readonly string[];
  readonly criteria: readonly string[];
}

export interface CoreScoring {
  readonly version: string;
  readonly framework_version: string;
  readonly scopes: Readonly<Record<AuditType, Scope>>;
  readonly specs: readonly ScoringSpec[];
}

export const CORE_SCORING: CoreScoring = JSON.parse(SCORING_JSON) as CoreScoring;
const QUALITATIVE = [0, 25, 50, 75, 100];

/** Critères du périmètre d'un type d'audit, dans l'ordre du référentiel. */
export function scopeOf(framework: Framework, type: AuditType, scoring: CoreScoring = CORE_SCORING): string[] {
  const scope = scoring.scopes[type];
  if (scope === undefined) throw new AuditInputError(`type d’audit inconnu : ${String(type)}`);
  const out: string[] = [];
  for (const d of framework.dimensions) {
    for (const c of d.criteria) if (scope.dimensions.includes(d.id) || scope.criteria.includes(c.id)) out.push(c.id);
  }
  return out;
}

/**
 * Note chaque critère du périmètre : premier palier Core satisfait, sinon évaluation humaine (critères
 * hybrides ou IA seulement, quand le Core ne conclut pas), sinon N/D. Hors périmètre : N/A.
 */
export function scoreCriteria(
  framework: Framework,
  input: {
    readonly type: AuditType;
    readonly platform: string | null;
    readonly facts: Readonly<Record<string, FactValue>>;
    readonly assessments?: readonly Assessment[];
  },
  scoring: CoreScoring = CORE_SCORING,
): CriterionEvaluation[] {
  const scope = new Set(scopeOf(framework, input.type, scoring));
  const specs = new Map(scoring.specs.map((s) => [s.criterion, s]));
  const methods = new Map(framework.dimensions.flatMap((d) => d.criteria.map((c) => [c.id, c.method] as const)));
  const assessments = new Map<string, Assessment>();
  for (const a of input.assessments ?? []) {
    const method = methods.get(a.criterionId);
    if (method === undefined) throw new AuditInputError(`critère inconnu : ${a.criterionId}`);
    if (method === 'algorithmic') throw new AuditInputError(`${a.criterionId} est algorithmique : pas d’évaluation manuelle`);
    if (!QUALITATIVE.includes(a.score)) throw new AuditInputError(`${a.criterionId} : note hors de l’échelle 0/25/50/75/100`);
    if (assessments.has(a.criterionId)) throw new AuditInputError(`${a.criterionId} : évaluation en double`);
    if (typeof a.id !== 'string' || a.id.length === 0) throw new AuditInputError('évaluation sans preuve');
    assessments.set(a.criterionId, a);
  }
  const criteria: Readonly<Record<string, CriterionState>> = {};
  const out: CriterionEvaluation[] = [];
  for (const d of framework.dimensions) {
    for (const c of d.criteria) {
      const base = { criterionId: c.id, dimensionId: d.id };
      const spec = specs.get(c.id);
      if (!scope.has(c.id) || (input.platform !== null && spec?.not_applicable_platforms?.includes(input.platform))) {
        out.push({ ...base, status: 'not_applicable', score: null, origin: 'none', basis: null, band: null, evidenceIds: [], reasons: [], note: null, missing: [] });
        continue;
      }
      let done = false;
      if (spec !== undefined) {
        for (let i = 0; i < spec.bands.length && !done; i++) {
          const band = spec.bands[i]!;
          const r = evaluateCondition(band.when, { criteria, facts: input.facts });
          if (r.ok && r.evidenceIds.length > 0) {
            out.push({
              ...base,
              status: 'evaluated',
              score: band.score,
              origin: 'core',
              basis: spec.basis,
              band: i,
              evidenceIds: r.evidenceIds,
              reasons: r.reasons,
              note: spec.note ?? null,
              missing: [],
            });
            done = true;
          }
        }
      }
      if (done) continue;
      const a = assessments.get(c.id);
      if (a !== undefined) {
        out.push({ ...base, status: 'evaluated', score: a.score, origin: 'assessment', basis: null, band: null, evidenceIds: [a.id], reasons: [], note: a.note ?? null, missing: [] });
      } else {
        out.push({
          ...base,
          status: 'unavailable',
          score: null,
          origin: 'none',
          basis: null,
          band: null,
          evidenceIds: [],
          reasons: [],
          note: spec?.note ?? null,
          missing: spec === undefined ? [] : missingFacts(spec.bands.map((b) => b.when), input.facts),
        });
      }
    }
  }
  return out;
}

/** Faits cités par les conditions et absents des faits fournis, sans doublon, dans l'ordre de lecture. */
export function missingFacts(conditions: readonly Condition[], facts: Readonly<Record<string, unknown>>): string[] {
  const out: string[] = [];
  const visit = (c: Condition): void => {
    if ('all' in c) c.all.forEach(visit);
    else if ('any' in c) c.any.forEach(visit);
    else if ('not' in c) visit(c.not);
    else if ('fact' in c && facts[c.fact] === undefined && !out.includes(c.fact)) out.push(c.fact);
  };
  conditions.forEach(visit);
  return out;
}
