export {
  analyzeText,
  EditorialInputError,
  foldText,
  LONG_SENTENCE_WORDS,
  MAX_KEYWORD_LENGTH,
  MAX_KEYWORDS,
  MAX_TEXT_LENGTH,
  normalizeKeywords,
  normalizeSpaces,
  phraseSource,
  type CtaMatch,
  type PhraseCount,
  type TextAnalysis,
  type TextAnalysisOptions,
} from './text.ts';
export { analyzeTexts, MAX_TEXTS, TOP_HASHTAGS, type HashtagCount, type TextsAnalysis } from './texts.ts';
export { CTA, CTA_CATEGORIES, LEXICON_VERSION, type CtaCategory } from './lexicon.g.ts';
