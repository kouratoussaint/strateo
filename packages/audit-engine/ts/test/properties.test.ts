import { describe, expect, it } from 'vitest';
import { FACT_CATALOG } from '@strateo/recommendation-engine';
import { runCoreAudit, scopeOf } from '../src/index.ts';
import { FRAMEWORK, randomAudit } from '../scripts/corpus.ts';
import { mulberry32 } from '../scripts/random.ts';

describe('propriétés (300 audits pseudo-aléatoires)', () => {
  const rand = mulberry32(3);
  const audits = Array.from({ length: 300 }, () => randomAudit(rand));
  it('invariants', () => {
    for (const data of audits) {
      const r = runCoreAudit(FRAMEWORK, data);
      const scope = new Set(scopeOf(FRAMEWORK, data.type));
      expect(r.criteria).toHaveLength(80);
      for (const c of r.criteria) {
        if (!scope.has(c.criterionId)) expect(c.status).toBe('not_applicable');
        if (c.status === 'evaluated') {
          expect([0, 25, 50, 75, 100]).toContain(c.score);
          expect(c.evidenceIds.length).toBeGreaterThan(0);
        } else expect(c.score).toBeNull();
      }
      for (const [k, v] of Object.entries(r.facts)) {
        expect(FACT_CATALOG.has(k)).toBe(true);
        if (typeof v.value === 'number') expect(Number.isFinite(v.value)).toBe(true);
        expect(v.evidenceIds!.length).toBeGreaterThan(0);
      }
      for (const rec of r.recommendations.recommendations) {
        expect(scope.has(rec.criterionId)).toBe(true);
        if (rec.basis !== 'missing_data') expect(rec.evidenceIds.length).toBeGreaterThan(0);
      }
      if (r.score.globalScore !== null) expect(r.score.globalScore).toBeLessThanOrEqual(100);
    }
  });
});
