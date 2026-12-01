import { computeScore } from '@strateo/score-engine';
import { describe, expect, it } from 'vitest';
import { buildCriteria } from './criteria';
import { FRAMEWORK, PLATFORMS, SECTORS } from './referentiel';

describe('référentiel du laboratoire', () => {
  it('reprend les 8 dimensions, 80 critères, 5 plateformes et 13 secteurs du dépôt', () => {
    expect(FRAMEWORK.dimensions).toHaveLength(8);
    expect(FRAMEWORK.dimensions.flatMap((d) => d.criteria)).toHaveLength(80);
    expect(PLATFORMS).toEqual(['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube']);
    expect(SECTORS).toHaveLength(13);
    expect(SECTORS.every((s) => s.label.length > 0)).toBe(true);
  });
});

describe('buildCriteria', () => {
  it('omet les critères hors audit et ordonne les entrées comme le référentiel', () => {
    const built = buildCriteria(
      FRAMEWORK,
      {
        SERVICE_001: { choice: 'not_applicable', raw: '' },
        PROFILE_002: { choice: 'evaluated', raw: '75,5' },
        PROFILE_001: { choice: 'unavailable', raw: '40' },
        PROFILE_003: { choice: 'out', raw: '90' },
      },
      'screenshot',
    );
    expect(built.scoreInputs).toEqual([
      { criterionId: 'PROFILE_001', status: 'unavailable', score: null },
      { criterionId: 'PROFILE_002', status: 'evaluated', score: 75.5, evidence: [{ id: 'labo:PROFILE_002', source: 'screenshot' }] },
      { criterionId: 'SERVICE_001', status: 'not_applicable', score: null },
    ]);
    expect(built.recommendationCriteria).toEqual({
      PROFILE_001: { status: 'unavailable', score: null },
      PROFILE_002: { status: 'evaluated', score: 75.5, evidenceIds: ['labo:PROFILE_002'] },
      SERVICE_001: { status: 'not_applicable', score: null },
    });
    expect(built.parseErrors).toEqual({});
  });

  it('une note illisible ou hors bornes reste signalée au score et n’est pas transmise aux recommandations', () => {
    const built = buildCriteria(
      FRAMEWORK,
      { PROFILE_001: { choice: 'evaluated', raw: 'bien' }, PROFILE_002: { choice: 'evaluated', raw: '120' } },
      'manual_entry',
    );
    expect(Object.keys(built.parseErrors)).toEqual(['PROFILE_001']);
    expect(built.scoreInputs.map((i) => i.score)).toEqual([null, 120]);
    expect(built.recommendationCriteria).toEqual({});
  });

  it('produit des entrées acceptées par le moteur de score', () => {
    const entries = Object.fromEntries(
      FRAMEWORK.dimensions.flatMap((d) => d.criteria.map((c) => [c.id, { choice: 'evaluated' as const, raw: '50' }])),
    );
    const result = computeScore(FRAMEWORK, buildCriteria(FRAMEWORK, entries, 'api').scoreInputs);
    expect(result.status).toBe('published');
    expect(result.globalScore).toBe(50);
    expect(result.coverage).toBe(100);
    expect(result.reliability).toBe(1);
  });
});
