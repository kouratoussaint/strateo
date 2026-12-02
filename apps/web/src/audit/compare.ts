import { compareAudits, type AuditSnapshot, type ComparabilityIssue, type ComparisonResult, type EvidenceSource } from '@strateo/score-engine';
import type { AuditDetail, AuditSummary } from '../data/audits';
import { FRAMEWORK } from './framework';

export const ISSUE_LABELS: Readonly<Record<ComparabilityIssue, string>> = {
  PLATFORM_MISMATCH: 'Les deux audits ne portent pas sur le même réseau.',
  FRAMEWORK_VERSION_MISMATCH: 'Les deux audits n’utilisent pas la même version du référentiel.',
  MODE_MISMATCH: 'Les deux audits n’utilisent pas la même méthode d’analyse.',
  PERIOD_DURATION_MISMATCH: 'Les durées des périodes analysées diffèrent de plus de 10 %.',
  INVALID_PERIOD: 'La période d’un des deux audits est invalide.',
  NO_COMMON_CRITERIA: 'Aucun critère n’a été évalué dans les deux audits.',
};

/** Méthode de l'audit : « ai » dès qu'un critère a été apprécié par l'IA, sinon « core ». */
export const auditMode = (a: Pick<AuditDetail, 'criteria'>): string => (a.criteria.some((c) => c.method === 'ai' || c.method === 'hybrid') ? 'ai' : 'core');

/** Instantané pour le moteur : critères avec leurs preuves enregistrées (source et confiance). */
export function toSnapshot(a: AuditDetail): AuditSnapshot {
  const evidence = new Map(a.evidence.map((e) => [e.id, e] as const));
  return {
    platform: a.platform,
    frameworkVersion: a.frameworkVersion,
    mode: auditMode(a),
    periodStart: a.periodStart.slice(0, 10),
    periodEnd: a.periodEnd.slice(0, 10),
    inputs: a.criteria.map((c) => ({
      criterionId: c.criterionId,
      status: c.status,
      score: c.status === 'evaluated' ? c.score : null,
      evidence: c.evidenceIds.flatMap((id) => {
        const e = evidence.get(id);
        return e ? [{ id, source: e.source as EvidenceSource, confidence: e.confidence }] : [];
      }),
    })),
  };
}

export type CriterionChange = { readonly criterionId: string; readonly before: number; readonly after: number; readonly change: number };

export type Comparison = ComparisonResult & { readonly changes: readonly CriterionChange[] };

/** Données d'audit incomplètes (preuve manquante, valeur hors bornes) : comparaison impossible, sans planter la page. */
export const INCOMPLETE = 'INCOMPLETE_DATA' as const;

/**
 * Compare un audit à un audit de référence avec le moteur (mêmes règles que le score : même réseau, référentiel,
 * méthode, durée comparable, critères communs, recalcul sur l'intersection). Écarts par critère, du plus grand au plus petit.
 */
export function compare(reference: AuditDetail, current: AuditDetail): Comparison | typeof INCOMPLETE {
  let result: ComparisonResult;
  try {
    result = compareAudits(FRAMEWORK, toSnapshot(reference), toSnapshot(current));
  } catch {
    return INCOMPLETE;
  }
  const before = new Map(reference.criteria.map((c) => [c.criterionId, c.score] as const));
  const after = new Map(current.criteria.map((c) => [c.criterionId, c.score] as const));
  const changes = result.commonCriteria
    .map((id) => {
      const b = before.get(id) ?? 0;
      const a = after.get(id) ?? 0;
      return { criterionId: id, before: b, after: a, change: a - b };
    })
    .sort((x, y) => Math.abs(y.change) - Math.abs(x.change));
  return { ...result, changes };
}

const finished = (s: AuditSummary) => s.status === 'completed' || s.status === 'partial';
const key = (s: AuditSummary) => `${s.periodEnd.slice(0, 10)}|${s.completedAt ?? ''}`;

/** Audits terminés antérieurs (fin de période, puis date de réalisation), du plus récent au plus ancien. */
export function earlierAudits(all: readonly AuditSummary[], current: AuditSummary): AuditSummary[] {
  return all
    .filter((s) => s.id !== current.id && finished(s) && key(s) < key(current))
    .sort((a, b) => key(b).localeCompare(key(a)));
}
