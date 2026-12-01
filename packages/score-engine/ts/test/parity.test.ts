import { describe, expect, it } from 'vitest';
import { computeScore } from '../src/index.ts';
import { framework, readJson } from './helpers.ts';
import { buildCorpus, type ParityCorpus } from '../scripts/corpus.ts';

describe('corpus de parité Dart/TS', () => {
  const committed = readJson<ParityCorpus>('tests/fixtures/score/parity-corpus.json');

  it('est à jour (sinon : pnpm parity:generate)', () => {
    expect(buildCorpus(framework)).toEqual(committed);
  });

  it('chaque cas est reproduit par le moteur TS', () => {
    for (const c of committed.cases) {
      const r = computeScore(framework, c.inputs, { platform: c.platform });
      expect(r.globalScore).toBe(c.expected.globalScore);
      expect(r.coverage).toBe(c.expected.coverage);
      expect(r.reliability).toBe(c.expected.reliability);
      expect(r.status).toBe(c.expected.status);
    }
  });
});
