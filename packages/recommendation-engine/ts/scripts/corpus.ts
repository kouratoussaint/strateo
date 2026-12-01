import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_RULES,
  evaluateRules,
  FACT_CATALOG,
  type CriterionState,
  type FactValue,
  type FrameworkInfo,
  type RecommendationInput,
  type RecommendationResult,
} from '../src/index.ts';
import { int, mulberry32, pick } from './random.ts';
import { scenarioFor } from './scenarios.ts';

export const PARITY_SEED = 20261201;
export const RANDOM_CASES = 25;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const FRAMEWORK = JSON.parse(readFileSync(join(root, 'frameworks/reference.json'), 'utf8')) as FrameworkInfo;
const SECTORS = Object.keys(JSON.parse(readFileSync(join(root, 'frameworks/sectors.json'), 'utf8')) as object);

/** Forme compacte d'un résultat, comparée par le test de parité Dart. */
export function compact(r: RecommendationResult) {
  return {
    recommendations: r.recommendations.map((x) => ({
      ruleId: x.ruleId,
      dimensionId: x.dimensionId,
      priority: x.priority,
      priorityLevel: x.priorityLevel,
      override: x.override,
      evidenceIds: x.evidenceIds,
      reasons: x.reasons.map((m) => [m.kind, m.subject, m.op, m.threshold, m.actual, m.unit]),
    })),
    suppressed: r.suppressed.map((s) => s.ruleId),
  };
}

export function randomInput(rand: () => number): Omit<RecommendationInput, 'framework'> {
  const criteria: Record<string, CriterionState> = {};
  for (const d of FRAMEWORK.dimensions) {
    for (const c of d.criteria) {
      const r = rand();
      if (r < 0.2) continue;
      if (r < 0.3) criteria[c.id] = { status: 'unavailable', score: null };
      else if (r < 0.35) criteria[c.id] = { status: 'not_applicable', score: null };
      else {
        const score = pick(rand, [0, 25, 50, 75, 100, int(rand, 0, 100)]);
        criteria[c.id] = { status: 'evaluated', score, evidenceIds: rand() < 0.9 ? [`e-${c.id}`] : [] };
      }
    }
  }
  const facts: Record<string, FactValue> = {};
  for (const [key, def] of FACT_CATALOG) {
    if (rand() < 0.4) continue;
    const value =
      def.type === 'boolean'
        ? rand() < 0.5
        : def.unit === 'percent'
          ? pick(rand, [0, 10, 20, 30, 50, 80, 100, -40, -10, int(rand, 0, 100)])
          : pick(rand, [0, 1, 2, 10, 24, 30, 90, 1.5, int(rand, 0, 200)]);
    facts[key] = { value, evidenceIds: rand() < 0.9 ? [`f-${key}`] : [] };
  }
  const platforms = [null, ...Object.keys(FRAMEWORK.platform_weights)];
  return { platform: pick(rand, platforms), sector: rand() < 0.3 ? null : pick(rand, SECTORS), criteria, facts };
}

export function buildCorpus() {
  const rules = DEFAULT_RULES.rules.flatMap((rule) => {
    const pos = scenarioFor(rule, true, FRAMEWORK, FACT_CATALOG);
    const neg = scenarioFor(rule, false, FRAMEWORK, FACT_CATALOG);
    return [pos, neg].map((s) => ({ ...s, expected: compact(evaluateRules({ framework: FRAMEWORK, ...s.input })) }));
  });
  const rand = mulberry32(PARITY_SEED);
  const random = Array.from({ length: RANDOM_CASES }, (_, id) => {
    const input = randomInput(rand);
    return { id, input, expected: compact(evaluateRules({ framework: FRAMEWORK, ...input })) };
  });
  return { generator: 'mulberry32', seed: PARITY_SEED, rulesVersion: DEFAULT_RULES.version, rules, random };
}
