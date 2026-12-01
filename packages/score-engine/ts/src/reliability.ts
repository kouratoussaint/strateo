import type { CriterionInput, EvidenceInput, EvidenceSource } from './types.ts';

/** Coefficients conventionnels (docs/04-score.md). Ce ne sont pas des probabilités. */
export const FIXED_COEFFICIENTS: Readonly<Record<Exclude<EvidenceSource, 'ocr' | 'ai_qualitative'>, number>> = {
  api: 1,
  export: 0.95,
  public_verified: 0.9,
  screenshot: 0.8,
  manual_entry: 0.65,
};

export const OCR_RANGE = { min: 0.6, max: 0.9 } as const;
export const AI_QUALITATIVE_RANGE = { min: 0.5, max: 0.8 } as const;

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

export function evidenceCoefficient(evidence: EvidenceInput): number {
  switch (evidence.source) {
    case 'ocr':
      return clamp(evidence.confidence ?? OCR_RANGE.min, OCR_RANGE.min, OCR_RANGE.max);
    case 'ai_qualitative':
      return clamp(evidence.confidence ?? AI_QUALITATIVE_RANGE.min, AI_QUALITATIVE_RANGE.min, AI_QUALITATIVE_RANGE.max);
    default:
      return FIXED_COEFFICIENTS[evidence.source];
  }
}

/**
 * Coefficient d'un critère évalué : minimum des preuves indispensables et du
 * coefficient de méthode. Si aucune preuve n'est marquée indispensable, toutes comptent.
 */
export function criterionReliability(input: CriterionInput): number | null {
  const evidence = input.evidence ?? [];
  const indispensable = evidence.filter((e) => e.indispensable !== false);
  const considered = indispensable.length > 0 ? indispensable : evidence;
  let result: number | null = null;
  for (const e of considered) {
    const c = evidenceCoefficient(e);
    result = result === null ? c : Math.min(result, c);
  }
  if (input.methodCoefficient !== undefined && input.methodCoefficient !== null) {
    result = result === null ? input.methodCoefficient : Math.min(result, input.methodCoefficient);
  }
  return result;
}
