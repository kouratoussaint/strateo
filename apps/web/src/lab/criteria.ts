import type { CriterionState } from '@strateo/recommendation-engine';
import type { CriterionInput, EvidenceSource, Framework } from '@strateo/score-engine';
import type { CriterionChoice } from './labels';
import { parseDecimal } from './parse';

/** Saisie d'un critère dans le laboratoire. « Hors audit » : absent des entrées (N/D pour le score). */
export interface CriterionEntry {
  readonly choice: CriterionChoice;
  /** Note saisie (0–100), utile seulement si le critère est évalué. */
  readonly raw: string;
}

export type CriteriaEntries = Readonly<Record<string, CriterionEntry>>;

/** Preuve fictive mais traçable : le laboratoire n'a pas de pièce justificative réelle. */
export const LAB_EVIDENCE_PREFIX = 'labo:';

export interface CriteriaBuild {
  readonly scoreInputs: CriterionInput[];
  readonly recommendationCriteria: Record<string, CriterionState>;
  /** Notes illisibles, par critère (le moteur signalera aussi les notes manquantes ou hors bornes). */
  readonly parseErrors: Readonly<Record<string, string>>;
}

/** Convertit les saisies en entrées des moteurs, dans l'ordre du référentiel. */
export function buildCriteria(framework: Framework, entries: CriteriaEntries, source: EvidenceSource): CriteriaBuild {
  const scoreInputs: CriterionInput[] = [];
  const recommendationCriteria: Record<string, CriterionState> = {};
  const parseErrors: Record<string, string> = {};
  for (const d of framework.dimensions) {
    for (const c of d.criteria) {
      const entry = entries[c.id];
      if (entry === undefined || entry.choice === 'out') continue;
      const evidenceId = `${LAB_EVIDENCE_PREFIX}${c.id}`;
      if (entry.choice !== 'evaluated') {
        scoreInputs.push({ criterionId: c.id, status: entry.choice, score: null });
        recommendationCriteria[c.id] = { status: entry.choice, score: null };
        continue;
      }
      const parsed = parseDecimal(entry.raw);
      if (parsed.error !== null) parseErrors[c.id] = parsed.error;
      const score = parsed.value;
      scoreInputs.push({ criterionId: c.id, status: 'evaluated', score, evidence: [{ id: evidenceId, source }] });
      // Le moteur de recommandations exige une note valide : un critère mal noté n'y est pas transmis.
      if (score !== null && score >= 0 && score <= 100) {
        recommendationCriteria[c.id] = { status: 'evaluated', score, evidenceIds: [evidenceId] };
      }
    }
  }
  return { scoreInputs, recommendationCriteria, parseErrors };
}
