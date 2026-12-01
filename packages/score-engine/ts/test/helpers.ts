import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CriterionInput, EvidenceInput, Framework } from '../src/index.ts';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const readJson = <T>(relative: string): T => JSON.parse(readFileSync(join(repoRoot, relative), 'utf8')) as T;
export const framework = readJson<Framework>('frameworks/reference.json');

type EvidenceSpec = Omit<EvidenceInput, 'id'>;
export interface CriterionSpec {
  status: CriterionInput['status'];
  score?: number | null;
  evidence?: EvidenceSpec[];
  methodCoefficient?: number;
}
export interface InputSpec {
  default?: CriterionSpec | null;
  dimensions?: Record<string, CriterionSpec | null>;
  criteria?: Record<string, CriterionSpec | null>;
  extraInputs?: CriterionInput[];
}

/** Construit les entrées selon tests/fixtures/score/README.md (identique au helper Dart). */
export function buildInputs(spec: InputSpec): CriterionInput[] {
  const inputs: CriterionInput[] = [];
  for (const dimension of framework.dimensions) {
    for (const criterion of dimension.criteria) {
      let s: CriterionSpec | null | undefined;
      if (spec.criteria && criterion.id in spec.criteria) s = spec.criteria[criterion.id];
      else if (spec.dimensions && dimension.id in spec.dimensions) s = spec.dimensions[dimension.id];
      else s = spec.default;
      if (s === null || s === undefined) continue;
      const evidenceSpec = s.evidence ?? (s.status === 'evaluated' ? [{ source: 'export' as const }] : []);
      const evidence: EvidenceInput[] = evidenceSpec.map((e, i) => ({ ...e, id: `${criterion.id}-e${i}` }));
      inputs.push({
        criterionId: criterion.id,
        status: s.status,
        score: 'score' in s ? (s.score ?? null) : null,
        evidence,
        ...(s.methodCoefficient !== undefined ? { methodCoefficient: s.methodCoefficient } : {}),
      });
    }
  }
  return [...inputs, ...(spec.extraInputs ?? [])];
}

export const close = (actual: number | null | undefined, expected: number | null): boolean =>
  expected === null ? actual === null : actual !== null && actual !== undefined && Math.abs(actual - expected) < 1e-9;
