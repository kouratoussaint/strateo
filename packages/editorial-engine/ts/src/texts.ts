import type { CtaCategory } from './lexicon.g.ts';
import { CTA_CATEGORIES } from './lexicon.g.ts';
import {
  analyzeText,
  EditorialInputError,
  foldText,
  normalizeKeywords,
  normalizeSpaces,
  type PhraseCount,
  type TextAnalysis,
  type TextAnalysisOptions,
} from './text.ts';

export const MAX_TEXTS = 2_000;
export const TOP_HASHTAGS = 20;

export interface HashtagCount {
  readonly hashtag: string;
  readonly count: number;
}

export interface TextsAnalysis {
  readonly count: number;
  /** Textes vides ou blancs (exclus des moyennes et des parts). */
  readonly emptyCount: number;
  readonly meanCharacters: number | null;
  readonly meanWords: number | null;
  readonly meanHashtags: number | null;
  /** Parts en % des textes non vides. */
  readonly shareWithCta: number | null;
  readonly shareWithHashtags: number | null;
  readonly shareWithQuestion: number | null;
  readonly shareWithEmoji: number | null;
  /** Textes identiques (après normalisation) à un texte précédent, en % des textes non vides. */
  readonly duplicateShare: number | null;
  readonly ctaCategoryCounts: Readonly<Record<CtaCategory, number>>;
  /** Hashtags les plus fréquents (nombre de textes), égalité départagée par ordre alphabétique. */
  readonly topHashtags: readonly HashtagCount[];
  /** Occurrences cumulées de chaque mot-clé. */
  readonly keywords: readonly PhraseCount[];
  /** Mots-clés présents dans au moins un texte ÷ mots-clés fournis × 100. */
  readonly keywordCoverage: number | null;
  readonly items: readonly TextAnalysis[];
}

const pct = (n: number, d: number): number | null => (d === 0 ? null : (n / d) * 100);
const mean = (sum: number, d: number): number | null => (d === 0 ? null : sum / d);

/** Analyse d'un ensemble de textes (légendes d'une période) : moyennes, parts, doublons, hashtags récurrents. */
export function analyzeTexts(texts: readonly string[], options: TextAnalysisOptions = {}): TextsAnalysis {
  if (texts.length > MAX_TEXTS) throw new EditorialInputError(`trop de textes (> ${MAX_TEXTS})`);
  const keywords = normalizeKeywords(options.keywords ?? []);
  const items = texts.map((t) => analyzeText(t, { keywords }));
  const seen = new Set<string>();
  const ctaCategoryCounts = Object.fromEntries(CTA_CATEGORIES.map((c) => [c, 0])) as Record<CtaCategory, number>;
  const hashtagCounts = new Map<string, number>();
  const keywordTotals = keywords.map(() => 0);
  let nonEmpty = 0;
  let duplicates = 0;
  let chars = 0;
  let words = 0;
  let tags = 0;
  let withCta = 0;
  let withTags = 0;
  let withQuestion = 0;
  let withEmoji = 0;

  items.forEach((a, i) => {
    a.keywords.forEach((k, j) => (keywordTotals[j]! += k.occurrences));
    const normalized = normalizeSpaces(foldText(texts[i]!));
    if (normalized.length === 0) return;
    nonEmpty++;
    if (seen.has(normalized)) duplicates++;
    seen.add(normalized);
    chars += a.characters;
    words += a.words;
    tags += a.hashtagOccurrences;
    if (a.ctaCategories.length > 0) withCta++;
    if (a.hashtags.length > 0) withTags++;
    if (a.questions > 0) withQuestion++;
    if (a.emojis > 0) withEmoji++;
    for (const c of a.ctaCategories) ctaCategoryCounts[c] += 1;
    for (const h of a.hashtags) hashtagCounts.set(h, (hashtagCounts.get(h) ?? 0) + 1);
  });

  const topHashtags = [...hashtagCounts.entries()]
    .map(([hashtag, count]) => ({ hashtag, count }))
    .sort((a, b) => (a.count !== b.count ? b.count - a.count : a.hashtag < b.hashtag ? -1 : a.hashtag > b.hashtag ? 1 : 0))
    .slice(0, TOP_HASHTAGS);
  const keywordCounts = keywords.map((phrase, j) => ({ phrase, occurrences: keywordTotals[j]! }));

  return {
    count: texts.length,
    emptyCount: texts.length - nonEmpty,
    meanCharacters: mean(chars, nonEmpty),
    meanWords: mean(words, nonEmpty),
    meanHashtags: mean(tags, nonEmpty),
    shareWithCta: pct(withCta, nonEmpty),
    shareWithHashtags: pct(withTags, nonEmpty),
    shareWithQuestion: pct(withQuestion, nonEmpty),
    shareWithEmoji: pct(withEmoji, nonEmpty),
    duplicateShare: pct(duplicates, nonEmpty),
    ctaCategoryCounts,
    topHashtags,
    keywords: keywordCounts,
    keywordCoverage: keywords.length === 0 ? null : pct(keywordCounts.filter((k) => k.occurrences > 0).length, keywords.length),
    items,
  };
}
