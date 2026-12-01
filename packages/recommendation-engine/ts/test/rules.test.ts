import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, evaluateRules, FACT_CATALOG } from '../src/index.ts';
import { FRAMEWORK } from '../scripts/corpus.ts';
import { scenarioFor } from '../scripts/scenarios.ts';

/** Chaque règle est testée : un cas qui la déclenche, un cas qui ne la déclenche pas, un cas sans preuve. */
describe(`${DEFAULT_RULES.rules.length} règles, chacune testée`, () => {
  it('au moins 150 règles, tous les critères couverts', () => {
    expect(DEFAULT_RULES.rules.length).toBeGreaterThanOrEqual(150);
    const covered = new Set(DEFAULT_RULES.rules.map((r) => r.criterion_id));
    for (const d of FRAMEWORK.dimensions) for (const c of d.criteria) expect(covered.has(c.id), c.id).toBe(true);
  });

  for (const rule of DEFAULT_RULES.rules) {
    it(`${rule.id} — ${rule.title}`, () => {
      const pos = scenarioFor(rule, true, FRAMEWORK, FACT_CATALOG);
      const fired = evaluateRules({ framework: FRAMEWORK, ...pos.input }).recommendations.find((r) => r.ruleId === rule.id);
      expect(fired, 'déclenchée sur son cas positif').toBeDefined();
      expect(fired!.reasons.length).toBeGreaterThan(0);
      if (rule.requires_evidence) expect(fired!.evidenceIds.length).toBeGreaterThan(0);

      const neg = scenarioFor(rule, false, FRAMEWORK, FACT_CATALOG);
      const ids = evaluateRules({ framework: FRAMEWORK, ...neg.input }).recommendations.map((r) => r.ruleId);
      expect(ids, 'non déclenchée sur son cas négatif').not.toContain(rule.id);

      if (rule.requires_evidence) {
        const strip = <T extends { evidenceIds?: readonly string[] }>(o: Record<string, T>) =>
          Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { ...v, evidenceIds: [] }]));
        const r = evaluateRules({ framework: FRAMEWORK, ...pos.input, criteria: strip(pos.input.criteria), facts: strip(pos.input.facts) });
        expect(r.recommendations.map((x) => x.ruleId)).not.toContain(rule.id);
        expect(r.suppressed).toContainEqual({ ruleId: rule.id, reason: 'no_evidence' });
      }
    });
  }
});
