import { describe, expect, it } from 'vitest';
import { computeScore, evidenceCoefficient, type CriterionInput } from '../src/index.ts';
import { framework } from './helpers.ts';
import { mulberry32, randomInputs } from '../scripts/corpus.ts';

const allIds = framework.dimensions.flatMap((d) => d.criteria.map((c) => c.id));

describe('propriétés du score', () => {
  it('reste dans [0 ; 100] et la couverture dans [0 ; 100] (500 cas pseudo-aléatoires)', () => {
    const rand = mulberry32(42);
    for (let i = 0; i < 500; i += 1) {
      const { inputs, platform } = randomInputs(framework, rand);
      const r = computeScore(framework, inputs, { platform });
      if (r.globalScore !== null) {
        expect(r.globalScore).toBeGreaterThanOrEqual(0);
        expect(r.globalScore).toBeLessThanOrEqual(100);
      }
      if (r.coverage !== null) {
        expect(r.coverage).toBeGreaterThanOrEqual(0);
        expect(r.coverage).toBeLessThanOrEqual(100 + 1e-9);
      }
      if (r.reliability !== null) {
        expect(r.reliability).toBeGreaterThanOrEqual(0.5 - 1e-12);
        expect(r.reliability).toBeLessThanOrEqual(1 + 1e-12);
      }
    }
  });

  it("ne dépend pas de l'ordre des entrées", () => {
    const rand = mulberry32(7);
    const { inputs, platform } = randomInputs(framework, rand);
    const a = computeScore(framework, inputs, { platform });
    const b = computeScore(framework, [...inputs].reverse(), { platform });
    expect(b).toEqual(a);
  });

  it("un N/D ne vaut jamais 0 : passer un critère de N/D à 0 change le score", () => {
    const base: CriterionInput[] = allIds.map((id) => ({ criterionId: id, status: 'evaluated', score: 80, evidence: [{ id: 'e', source: 'export' }] }));
    const nd = base.map((i) => (i.criterionId === 'ENGAGEMENT_001' ? { criterionId: i.criterionId, status: 'unavailable' as const, score: null } : i));
    const zero = base.map((i) => (i.criterionId === 'ENGAGEMENT_001' ? { ...i, score: 0 } : i));
    const rNd = computeScore(framework, nd);
    const rZero = computeScore(framework, zero);
    expect(rNd.globalScore).toBeCloseTo(80, 9);
    expect(rZero.globalScore).toBeLessThan(80);
    expect(rNd.coverage).toBeLessThan(100);
    expect(rZero.coverage).toBeCloseTo(100, 9);
  });

  it('ne modifie pas les entrées', () => {
    const inputs: CriterionInput[] = [{ criterionId: 'PROFILE_001', status: 'evaluated', score: 50, evidence: [{ id: 'e', source: 'api' }] }];
    const snapshot = JSON.stringify(inputs);
    computeScore(framework, inputs);
    expect(JSON.stringify(inputs)).toBe(snapshot);
  });

  it('borne les coefficients OCR et IA qualitative', () => {
    expect(evidenceCoefficient({ id: 'a', source: 'ocr', confidence: 0.2 })).toBe(0.6);
    expect(evidenceCoefficient({ id: 'a', source: 'ocr', confidence: 0.99 })).toBe(0.9);
    expect(evidenceCoefficient({ id: 'a', source: 'ocr' })).toBe(0.6);
    expect(evidenceCoefficient({ id: 'a', source: 'ai_qualitative', confidence: 0.95 })).toBe(0.8);
    expect(evidenceCoefficient({ id: 'a', source: 'ai_qualitative' })).toBe(0.5);
    expect(evidenceCoefficient({ id: 'a', source: 'manual_entry' })).toBe(0.65);
  });
});
