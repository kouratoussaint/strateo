import { describe, expect, it } from 'vitest';
import { compareAudits, computeScore, formatScoreFr, ScoreInputError, type ScoreResult } from '../src/index.ts';
import { buildInputs, framework, readJson, type InputSpec } from './helpers.ts';

interface KitFixture { name: string; dimension_scores: (number | null)[]; expected_score: number | null; expected_coverage: number }
interface ScoreCase extends InputSpec { name: string; platform: string | null; expected: Record<string, unknown> }
interface DisplayCase { value: number | null; kind: 'score' | 'coverage'; text: string }
interface SnapshotSpec extends InputSpec { platform: string | null; mode: string; periodStart: string; periodEnd: string }
interface ComparisonCase { name: string; previous: SnapshotSpec; current: SnapshotSpec; expected: Record<string, unknown> }

const kit = readJson<KitFixture[]>('tests/fixtures/score/kit-dimension-fixtures.json');
const engine = readJson<{ score: ScoreCase[]; display: DisplayCase[]; comparison: ComparisonCase[] }>(
  'tests/fixtures/score/engine-fixtures.json',
);

const expectNumber = (actual: number | null, expected: unknown) => {
  if (expected === null) expect(actual).toBeNull();
  else expect(actual).toBeCloseTo(expected as number, 9);
};

describe('fixtures du kit (niveau dimension)', () => {
  it.each(kit)('$name', (fx) => {
    const dimensions: InputSpec['dimensions'] = {};
    framework.dimensions.forEach((d, i) => {
      const s = fx.dimension_scores[i];
      dimensions[d.id] = s === null || s === undefined ? { status: 'unavailable' } : { status: 'evaluated', score: s };
    });
    const result = computeScore(framework, buildInputs({ dimensions }));
    expectNumber(result.globalScore, fx.expected_score);
    expectNumber(result.coverage, fx.expected_coverage);
  });
});

describe('fixtures du moteur (niveau critère)', () => {
  it.each(engine.score)('$name', (fx) => {
    const inputs = buildInputs(fx);
    const options = { platform: fx.platform };
    const exp = fx.expected;
    if ('errorCodes' in exp) {
      let error: unknown;
      try {
        computeScore(framework, inputs, options);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(ScoreInputError);
      expect((error as ScoreInputError).issues.map((i) => i.code)).toEqual(exp.errorCodes);
      return;
    }
    const r: ScoreResult = computeScore(framework, inputs, options);
    for (const key of ['globalScore', 'coverage', 'reliability'] as const) if (key in exp) expectNumber(r[key], exp[key]);
    for (const key of ['status', 'scoreLevel', 'coverageLevel', 'weightsSource', 'evaluatedCount', 'unavailableCount', 'notApplicableCount'] as const) {
      if (key in exp) expect(r[key]).toEqual(exp[key]);
    }
    const dims = (exp.dimensions ?? {}) as Record<string, { score?: number | null; coverage?: number | null; excluded?: boolean }>;
    for (const [id, d] of Object.entries(dims)) {
      const actual = r.dimensions.find((x) => x.id === id);
      expect(actual).toBeDefined();
      if ('score' in d) expectNumber(actual!.score, d.score);
      if ('coverage' in d) expectNumber(actual!.coverage, d.coverage);
      if ('excluded' in d) expect(actual!.excluded).toBe(d.excluded);
    }
  });
});

describe('affichage', () => {
  it.each(engine.display)('$kind $value → $text', (fx) => {
    expect(formatScoreFr(fx.value, fx.kind)).toBe(fx.text);
  });
});

describe('comparaison', () => {
  it.each(engine.comparison)('$name', (fx) => {
    const snap = (s: SnapshotSpec) => ({
      platform: s.platform,
      mode: s.mode,
      periodStart: s.periodStart,
      periodEnd: s.periodEnd,
      frameworkVersion: framework.version,
      inputs: buildInputs(s),
    });
    const r = compareAudits(framework, snap(fx.previous), snap(fx.current));
    const exp = fx.expected;
    expect(r.comparable).toBe(exp.comparable);
    expect(r.issues).toEqual(exp.issues);
    expect(r.commonCriteria.length).toBe(exp.commonCount);
    if ('recomputedOnIntersection' in exp) expect(r.recomputedOnIntersection).toBe(exp.recomputedOnIntersection);
    if ('previousScore' in exp) expectNumber(r.previous?.globalScore ?? null, exp.previousScore);
    if ('currentScore' in exp) expectNumber(r.current?.globalScore ?? null, exp.currentScore);
    if ('currentCoverage' in exp) expectNumber(r.current?.coverage ?? null, exp.currentCoverage);
    expectNumber(r.delta, exp.delta);
  });
});
