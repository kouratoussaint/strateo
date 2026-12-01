import { describe, expect, it } from 'vitest';
import { analyzeText, analyzeTexts, CTA, foldText, normalizeSpaces } from '../src/index.ts';
import { randomKeywords, randomText } from '../scripts/corpus.ts';
import { mulberry32 } from '../scripts/random.ts';

describe('propriétés (500 textes pseudo-aléatoires)', () => {
  const rand = mulberry32(11);
  const texts = Array.from({ length: 500 }, () => ({ text: randomText(rand), keywords: randomKeywords(rand) }));

  it('invariants des comptages', () => {
    for (const { text, keywords } of texts) {
      const r = analyzeText(text, { keywords });
      expect(r.sentences).toBeLessThanOrEqual(r.words);
      expect(r.longSentences).toBeLessThanOrEqual(r.sentences);
      expect(r.hashtags.length).toBeLessThanOrEqual(r.hashtagOccurrences);
      expect(r.averageWordsPerSentence === null).toBe(r.sentences === 0);
      if (r.uppercaseRatio !== null) {
        expect(r.uppercaseRatio).toBeGreaterThanOrEqual(0);
        expect(r.uppercaseRatio).toBeLessThanOrEqual(100);
      }
      for (const c of r.callsToAction) expect(CTA[c.category]).toContain(c.phrase);
      expect(new Set(r.ctaCategories)).toEqual(new Set(r.callsToAction.map((c) => c.category)));
    }
  });

  it('insensible à la casse et aux accents pour les signaux du lexique', () => {
    for (const { text } of texts.slice(0, 200)) {
      const a = analyzeText(text);
      const b = analyzeText(foldText(text).toUpperCase());
      expect(b.ctaCategories).toEqual(a.ctaCategories);
      expect(b.hashtags).toEqual(a.hashtags);
      expect(b.promotions).toEqual(a.promotions);
    }
  });

  it('la normalisation est idempotente', () => {
    for (const { text } of texts) {
      const f = normalizeSpaces(foldText(text));
      expect(normalizeSpaces(foldText(f))).toBe(f);
    }
  });

  it('analyzeTexts agrège exactement les analyses individuelles', () => {
    const set = texts.slice(0, 60).map((t) => t.text);
    const r = analyzeTexts(set);
    expect(r.items).toEqual(set.map((t) => analyzeText(t)));
    const nonEmpty = set.filter((t) => normalizeSpaces(foldText(t)).length > 0).length;
    expect(r.count - r.emptyCount).toBe(nonEmpty);
  });

  it('aucune expression régulière ne dégénère sur un texte de taille maximale', () => {
    const big = Array.from({ length: 2000 }, (_, i) => texts[i % texts.length]!.text).join(' ').slice(0, 20_000);
    const start = performance.now();
    analyzeText(big, { keywords: ['pagne', 'formation'] });
    analyzeText('1'.repeat(20_000));
    analyzeText('#'.repeat(10_000) + 'a'.repeat(10_000));
    analyzeText('a@'.repeat(10_000));
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});
