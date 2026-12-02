import { describe, expect, it } from 'vitest';
import { runCoreAudit, type AuditData } from '../src/index.ts';
import { framework, readJson } from './helpers.ts';

/**
 * Performance mesurée (phase 12, ADR-0052) : objectif « score < 1 s ». Audit Core complet (faits, 46 critères, score,
 * recommandations) sur le cas le plus fourni du corpus de parité porté à 1 000 publications et 20 visuels, au-delà de ce
 * que la saisie accepte. Médiane de 5 passages ; parité Dart (audit_performance_test.dart).
 */
type Case = { data: AuditData & { posts: { items: { id: string; publishedAtMs: number }[] }; images: { id: string }[] } };

function heavyAuditData(): AuditData {
  const cases = readJson<{ cases: Case[] }>('tests/fixtures/audit/parity-corpus.json').cases;
  const base = cases.reduce((a, b) => (JSON.stringify(b.data).length > JSON.stringify(a.data).length ? b : a)).data;
  const items = base.posts.items;
  const images = base.images;
  return {
    ...base,
    posts: { ...base.posts, items: Array.from({ length: 1000 }, (_, i) => ({ ...(items[i % items.length] as object), id: `p${i}` })) },
    images: Array.from({ length: 20 }, (_, i) => ({ ...(images[i % images.length] as object), id: `img${i}` })),
  } as unknown as AuditData;
}

describe('performance', () => {
  it('audit Core complet en moins d’une seconde (1 000 publications, 20 visuels)', () => {
    const data = heavyAuditData();
    const runs: number[] = [];
    for (let i = 0; i < 5; i++) {
      const started = performance.now();
      const result = runCoreAudit(framework, data);
      runs.push(performance.now() - started);
      expect(result.score).toBeDefined();
    }
    const median = [...runs].sort((a, b) => a - b)[2] as number;
    console.info(`audit Core (TS) : médiane ${median.toFixed(1)} ms sur 5 passages`);
    expect(median).toBeLessThan(1000);
  });
});
