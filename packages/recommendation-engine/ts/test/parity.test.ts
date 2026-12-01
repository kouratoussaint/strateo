import { describe, expect, it } from 'vitest';
import { buildCorpus } from '../scripts/corpus.ts';
import { readJson } from './helpers.ts';

describe('corpus de parité', () => {
  it('le fichier commité correspond au moteur TS courant (sinon : pnpm parity:generate)', () => {
    expect(JSON.parse(JSON.stringify(buildCorpus()))).toEqual(readJson('tests/fixtures/recommendations/parity-corpus.json'));
  });
});
