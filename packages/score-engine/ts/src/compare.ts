import { computeScore } from './compute.ts';
import { THRESHOLD_EPSILON } from './levels.ts';
import type {
  AuditSnapshot,
  ComparabilityIssue,
  ComparisonResult,
  CriterionInput,
  Framework,
} from './types.ts';

export const DEFAULT_DURATION_TOLERANCE = 0.1;
const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Durée inclusive en jours d'une période AAAA-MM-JJ, ou null si invalide. */
export function periodDays(start: string, end: string): number | null {
  const s = parseDate(start);
  const e = parseDate(end);
  if (s === null || e === null || e < s) return null;
  return (e - s) / DAY_MS + 1;
}

function parseDate(value: string): number | null {
  const m = DATE_RE.exec(value);
  if (m === null) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const check = new Date(t);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return t;
}

/**
 * Compare deux audits uniquement s'ils sont comparables (même plateforme, référentiel,
 * mode, durée de période à ±tolérance) et recalcule les deux scores sur l'intersection
 * des critères évalués. Les critères écartés deviennent N/D (jamais N/A) pour ne pas gonfler la couverture.
 */
export function compareAudits(
  framework: Framework,
  previous: AuditSnapshot,
  current: AuditSnapshot,
  options: { durationTolerance?: number } = {},
): ComparisonResult {
  const tolerance = options.durationTolerance ?? DEFAULT_DURATION_TOLERANCE;
  const issues: ComparabilityIssue[] = [];

  if (previous.platform !== current.platform) issues.push('PLATFORM_MISMATCH');
  if (previous.frameworkVersion !== current.frameworkVersion || current.frameworkVersion !== framework.version) {
    issues.push('FRAMEWORK_VERSION_MISMATCH');
  }
  if (previous.mode !== current.mode) issues.push('MODE_MISMATCH');

  const d1 = periodDays(previous.periodStart, previous.periodEnd);
  const d2 = periodDays(current.periodStart, current.periodEnd);
  if (d1 === null || d2 === null) issues.push('INVALID_PERIOD');
  else if (Math.abs(d1 - d2) / Math.max(d1, d2) > tolerance + THRESHOLD_EPSILON) issues.push('PERIOD_DURATION_MISMATCH');

  const empty: ComparisonResult = {
    comparable: false,
    issues,
    commonCriteria: [],
    recomputedOnIntersection: false,
    previous: null,
    current: null,
    delta: null,
  };
  if (issues.length > 0) return empty;

  const prevById = new Map(previous.inputs.map((i) => [i.criterionId, i] as const));
  const curById = new Map(current.inputs.map((i) => [i.criterionId, i] as const));
  const common: string[] = [];
  let recomputed = false;
  const prevRestricted: CriterionInput[] = [];
  const curRestricted: CriterionInput[] = [];

  for (const dimension of framework.dimensions) {
    for (const criterion of dimension.criteria) {
      const p = prevById.get(criterion.id);
      const c = curById.get(criterion.id);
      const pEval = p?.status === 'evaluated';
      const cEval = c?.status === 'evaluated';
      if (pEval && cEval && p !== undefined && c !== undefined) {
        common.push(criterion.id);
        prevRestricted.push(p);
        curRestricted.push(c);
        continue;
      }
      if (pEval !== cEval) recomputed = true;
      const bothNa = p?.status === 'not_applicable' && c?.status === 'not_applicable';
      const status = bothNa ? 'not_applicable' : 'unavailable';
      prevRestricted.push({ criterionId: criterion.id, status, score: null });
      curRestricted.push({ criterionId: criterion.id, status, score: null });
    }
  }

  if (common.length === 0) return { ...empty, issues: ['NO_COMMON_CRITERIA'] };

  const platformOption = { platform: current.platform };
  const prevResult = computeScore(framework, prevRestricted, platformOption);
  const curResult = computeScore(framework, curRestricted, platformOption);
  const delta =
    prevResult.globalScore !== null && curResult.globalScore !== null ? curResult.globalScore - prevResult.globalScore : null;

  return {
    comparable: true,
    issues: [],
    commonCriteria: common,
    recomputedOnIntersection: recomputed,
    previous: prevResult,
    current: curResult,
    delta,
  };
}
