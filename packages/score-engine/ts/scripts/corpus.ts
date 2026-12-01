import { computeScore, type CriterionInput, type EvidenceSource, type Framework } from '../src/index.ts';

/** PRNG déterministe (mulberry32) : même graine → même corpus sur toute machine. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SOURCES: EvidenceSource[] = ['api', 'export', 'public_verified', 'screenshot', 'manual_entry', 'ocr', 'ai_qualitative'];
const QUALITATIVE = [0, 25, 50, 75, 100];

export function randomInputs(framework: Framework, rand: () => number): { inputs: CriterionInput[]; platform: string | null } {
  const platforms = [null, ...Object.keys(framework.platform_weights)];
  const platform = platforms[Math.floor(rand() * platforms.length)] ?? null;
  const inputs: CriterionInput[] = [];
  for (const d of framework.dimensions) {
    const dimMode = rand();
    for (const c of d.criteria) {
      const r = rand();
      const status = dimMode < 0.1 ? 'unavailable' : dimMode < 0.15 ? 'not_applicable' : r < 0.7 ? 'evaluated' : r < 0.9 ? 'unavailable' : 'not_applicable';
      if (status !== 'evaluated') {
        if (rand() < 0.5) inputs.push({ criterionId: c.id, status, score: null });
        continue;
      }
      const score = c.method === 'algorithmic' ? Math.round(rand() * 10000) / 100 : (QUALITATIVE[Math.floor(rand() * QUALITATIVE.length)] ?? 0);
      const n = 1 + Math.floor(rand() * 2);
      const evidence = Array.from({ length: n }, (_, i) => {
        const source = SOURCES[Math.floor(rand() * SOURCES.length)] ?? 'export';
        const withConfidence = source === 'ocr' || source === 'ai_qualitative';
        return {
          id: `${c.id}-e${i}`,
          source,
          ...(withConfidence ? { confidence: Math.round(rand() * 100) / 100 } : {}),
          ...(i > 0 && rand() < 0.3 ? { indispensable: false } : {}),
        };
      });
      const methodCoefficient = c.method !== 'algorithmic' && rand() < 0.3 ? 0.5 + Math.round(rand() * 30) / 100 : undefined;
      inputs.push({ criterionId: c.id, status, score, evidence, ...(methodCoefficient !== undefined ? { methodCoefficient } : {}) });
    }
  }
  return { inputs, platform };
}

export interface ParityCase {
  id: number;
  platform: string | null;
  inputs: CriterionInput[];
  expected: { status: string; globalScore: number | null; coverage: number | null; reliability: number | null; dimensionScores: (number | null)[] };
}
export interface ParityCorpus { generator: string; seed: number; frameworkVersion: string; cases: ParityCase[] }

export const PARITY_SEED = 20261201;
export const PARITY_SIZE = 200;

export function buildCorpus(framework: Framework): ParityCorpus {
  const rand = mulberry32(PARITY_SEED);
  const cases: ParityCase[] = [];
  for (let id = 0; id < PARITY_SIZE; id += 1) {
    const { inputs, platform } = randomInputs(framework, rand);
    const r = computeScore(framework, inputs, { platform });
    cases.push({
      id,
      platform,
      inputs,
      expected: {
        status: r.status,
        globalScore: r.globalScore,
        coverage: r.coverage,
        reliability: r.reliability,
        dimensionScores: r.dimensions.map((d) => d.score),
      },
    });
  }
  return { generator: '@strateo/score-engine scripts/corpus.ts (mulberry32)', seed: PARITY_SEED, frameworkVersion: framework.version, cases };
}
