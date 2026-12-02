import { describe, expect, it } from 'vitest';
import { AuditInputError, deriveFacts, runCoreAudit, scopeOf, type AuditData } from '../src/index.ts';
import { framework, readJson } from './helpers.ts';

interface Case {
  id: string;
  data: AuditData;
  expected: {
    facts?: Record<string, number | boolean>;
    scores: Record<string, number>;
    notApplicable?: string[];
    origins?: Record<string, string>;
    recommendationsInclude?: string[];
    recommendationsExclude?: string[];
    onlyDimension?: string;
  };
}
const cases = readJson<{ cases: Case[] }>('tests/fixtures/audit/cases.json').cases;

describe('audits établis à la main', () => {
  for (const c of cases) {
    it(c.id, () => {
      const r = runCoreAudit(framework, c.data);
      if (c.expected.facts !== undefined) {
        expect(Object.keys(r.facts).sort()).toEqual(Object.keys(c.expected.facts).sort());
        for (const [k, v] of Object.entries(c.expected.facts)) {
          const actual = r.facts[k]!.value;
          if (typeof v === 'number') expect(Math.abs((actual as number) - v), k).toBeLessThan(1e-9);
          else expect(actual, k).toBe(v);
          expect(r.facts[k]!.evidenceIds!.length, `${k} preuves`).toBeGreaterThan(0);
        }
      }
      const evaluated = Object.fromEntries(r.criteria.filter((x) => x.status === 'evaluated').map((x) => [x.criterionId, x.score]));
      expect(evaluated).toEqual(c.expected.scores);
      for (const id of c.expected.notApplicable ?? []) expect(r.criteria.find((x) => x.criterionId === id)!.status).toBe('not_applicable');
      for (const [id, origin] of Object.entries(c.expected.origins ?? {})) expect(r.criteria.find((x) => x.criterionId === id)!.origin).toBe(origin);
      const ids = r.recommendations.recommendations.map((x) => x.ruleId);
      for (const id of c.expected.recommendationsInclude ?? []) expect(ids, id).toContain(id);
      for (const id of c.expected.recommendationsExclude ?? []) expect(ids, id).not.toContain(id);
      if (c.expected.onlyDimension !== undefined) {
        for (const x of r.criteria) if (x.dimensionId !== c.expected.onlyDimension) expect(x.status).toBe('not_applicable');
        for (const rec of r.recommendations.recommendations) expect(rec.dimensionId).toBe(c.expected.onlyDimension);
      }
      for (const x of r.criteria.filter((y) => y.status === 'evaluated')) expect(x.evidenceIds.length).toBeGreaterThan(0);
    });
  }
});

describe('périmètres', () => {
  it('audit complet : 80 critères ; audit visuel : 10 critères', () => {
    expect(scopeOf(framework, 'full')).toHaveLength(80);
    expect(scopeOf(framework, 'visual')).toHaveLength(10);
    expect(scopeOf(framework, 'performance')).toHaveLength(20);
    expect(scopeOf(framework, 'profile')).toEqual(expect.arrayContaining(['PROFILE_001', 'SEO_001', 'SERVICE_001']));
  });
});

describe('aucune donnée : tout est N/D, jamais 0', () => {
  it('audit vide', () => {
    const r = runCoreAudit(framework, { type: 'full', platform: null, sector: null, period: { start: '2026-11-01', end: '2026-11-30' } });
    expect(r.facts).toEqual({});
    expect(r.criteria.every((x) => x.status === 'unavailable')).toBe(true);
    expect(r.score.globalScore).toBeNull();
    expect(r.finalStatus).toBe('partial');
    // Seuls les conseils « donnée à fournir » s'appliquent (aucun constat sans preuve).
    // « Liste des publications incomplète » ne s'ajoute pas à « Publications non fournies » (ADR-0054).
    expect(r.recommendations.recommendations.map((x) => x.title)).not.toContain('Liste des publications incomplète');
    expect(r.recommendations.recommendations.length).toBe(7);
    expect(r.recommendations.recommendations.every((x) => x.basis === 'missing_data')).toBe(true);
  });
});

describe('entrées invalides rejetées', () => {
  const base: AuditData = { type: 'full', platform: null, sector: null, period: { start: '2026-11-01', end: '2026-11-30' } };
  const bad: [string, AuditData][] = [
    ['fait manuel inconnu', { ...base, manualFacts: [{ id: 'm', source: 'manual_entry', key: 'x.y', value: 1 }] }],
    ['fait manuel de mauvais type', { ...base, manualFacts: [{ id: 'm', source: 'manual_entry', key: 'service.response_rate', value: true }] }],
    ['évaluation d’un critère algorithmique', { ...base, assessments: [{ id: 'a', source: 'manual_entry', criterionId: 'PROFILE_001', score: 50 }] }],
    ['note hors échelle', { ...base, assessments: [{ id: 'a', source: 'manual_entry', criterionId: 'CONTENT_001', score: 60 as 50 }] }],
    ['même preuve, deux sources', {
      ...base,
      profile: { id: 'x', source: 'screenshot', name: 'A' },
      account: { id: 'x', source: 'export', reach: 10 },
    }],
    ['plateforme inconnue', { ...base, platform: 'Snapchat' }],
  ];
  for (const [name, data] of bad) {
    it(name, () => {
      expect(() => runCoreAudit(framework, data)).toThrow(AuditInputError);
    });
  }
  it('faits : la saisie manuelle prime sur la mesure', () => {
    const f = deriveFacts({
      ...base,
      posts: { id: 'e', source: 'export', complete: true, items: [] },
      manualFacts: [{ id: 'm', source: 'manual_entry', key: 'content.posts_analyzed', value: 12 }],
    });
    expect(f.facts['content.posts_analyzed']).toEqual({ value: 12, evidenceIds: ['m'] });
  });
});
