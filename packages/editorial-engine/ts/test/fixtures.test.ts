import { describe, expect, it } from 'vitest';
import { analyzeText, analyzeTexts, EditorialInputError, type TextAnalysisOptions } from '../src/index.ts';
import { diff, readJson, textOf } from './helpers.ts';

interface Cases {
  text: { id: string; text: string; options?: TextAnalysisOptions; expected: Record<string, unknown> }[];
  errors: { id: string; text: string | { repeat: string; times: number }; options?: TextAnalysisOptions }[];
  texts: { id: string; texts: string[]; options?: TextAnalysisOptions; expected: Record<string, unknown> }[];
}
const cases = readJson<Cases>('tests/fixtures/editorial/cases.json');

describe('analyzeText — cas établis à la main', () => {
  for (const c of cases.text) {
    it(c.id, () => {
      expect(diff(analyzeText(c.text, c.options), c.expected)).toBeNull();
    });
  }
});

describe('entrées invalides rejetées', () => {
  for (const c of cases.errors) {
    it(c.id, () => {
      expect(() => analyzeText(textOf(c.text), c.options)).toThrow(EditorialInputError);
    });
  }
});

describe('analyzeTexts', () => {
  for (const c of cases.texts) {
    it(c.id, () => {
      expect(diff(analyzeTexts(c.texts, c.options), c.expected)).toBeNull();
    });
  }
});
