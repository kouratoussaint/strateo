import { describe, expect, it } from 'vitest';
import { analyzePosts, metricOf, METRIC_DEFINITIONS, UNAVAILABLE_REASON_LABELS_FR } from '../src/index.ts';
import { randomScenario } from '../scripts/corpus.ts';
import { mulberry32 } from '../scripts/random.ts';

describe('propriétés (500 scénarios pseudo-aléatoires)', () => {
  const rand = mulberry32(7);
  const scenarios = Array.from({ length: 500 }, () => randomScenario(rand));

  it('N/D n’est jamais 0 et toute valeur disponible est finie', () => {
    for (const s of scenarios) {
      const r = analyzePosts(s.posts, s.options);
      for (const m of r.metrics) {
        if (m.reason === null) expect(Number.isFinite(m.value)).toBe(true);
        else expect(m.value).toBeNull();
        expect(m.definition).toBe(METRIC_DEFINITIONS[m.key].definition);
      }
    }
  });

  it('les répartitions totalisent le nombre de publications analysées', () => {
    for (const s of scenarios) {
      const r = analyzePosts(s.posts, s.options);
      const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
      expect(sum(r.weekdayCounts)).toBe(r.postCount);
      expect(sum(r.hourCounts)).toBe(r.postCount);
      expect(sum(Object.values(r.formatCounts))).toBe(r.postCount);
      expect(r.postCount + r.outsidePeriodCount + r.undatedCount).toBe(s.posts.length);
    }
  });

  it('bornes : pourcentages de régularité dans [0 ; 100], écarts dans [0 ; jours]', () => {
    for (const s of scenarios) {
      const r = analyzePosts(s.posts, s.options);
      for (const key of ['active_weeks_ratio', 'format_diversity'] as const) {
        const v = metricOf(r.metrics, key)!.value;
        if (v !== null) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(100);
        }
      }
      for (const key of ['longest_gap_days', 'days_since_last_post'] as const) {
        const v = metricOf(r.metrics, key)!.value;
        if (v !== null) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(r.days);
        }
      }
    }
  });

  it('une liste incomplète ne produit aucune mesure de volume ni de rythme', () => {
    for (const s of scenarios.filter((x) => x.options.postsComplete !== true)) {
      const r = analyzePosts(s.posts, s.options);
      for (const key of ['post_count', 'posting_frequency', 'longest_gap_days', 'interactions_total'] as const) {
        expect(metricOf(r.metrics, key)!.reason).toBe('incomplete_post_list');
      }
    }
  });

  it('l’ordre des publications fournies ne change pas le résultat', () => {
    for (const s of scenarios.slice(0, 100)) {
      const a = analyzePosts(s.posts, s.options);
      const b = analyzePosts([...s.posts].reverse(), s.options);
      expect(b).toEqual(a);
    }
  });

  it('chaque raison N/D a un libellé français', () => {
    for (const label of Object.values(UNAVAILABLE_REASON_LABELS_FR)) expect(label.length).toBeGreaterThan(0);
  });
});
