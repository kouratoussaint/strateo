import {
  CTA,
  CTA_CATEGORIES,
  FOLD,
  LOCATION,
  OPENING_HOURS,
  PAYMENT_DELIVERY,
  PROMOTION,
  TRUST,
  type CtaCategory,
} from './lexicon.g.ts';

/** Garde-fous contre les entrées démesurées (unités UTF-16). */
export const MAX_TEXT_LENGTH = 20_000;
export const MAX_KEYWORDS = 200;
export const MAX_KEYWORD_LENGTH = 100;
/** Une phrase de plus de 25 mots est signalée comme longue. */
export const LONG_SENTENCE_WORDS = 25;

export class EditorialInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditorialInputError';
  }
}

export interface PhraseCount {
  readonly phrase: string;
  readonly occurrences: number;
}

export interface CtaMatch extends PhraseCount {
  readonly category: CtaCategory;
}

export interface TextAnalysis {
  /** Points de code. */
  readonly characters: number;
  readonly words: number;
  readonly sentences: number;
  /** Lignes non vides. */
  readonly lines: number;
  readonly averageWordsPerSentence: number | null;
  readonly longSentences: number;
  /** Hashtags normalisés (minuscules, sans accents), uniques, dans l'ordre d'apparition. */
  readonly hashtags: readonly string[];
  readonly hashtagOccurrences: number;
  readonly mentions: readonly string[];
  readonly urls: readonly string[];
  readonly emails: readonly string[];
  /** Chiffres seuls, « + » conservé pour l'indicatif. */
  readonly phones: readonly string[];
  /** Points de code « Extended_Pictographic ». */
  readonly emojis: number;
  readonly exclamations: number;
  readonly questions: number;
  /** Part des lettres en capitales parmi les lettres à casse (%), null sans lettre. */
  readonly uppercaseRatio: number | null;
  readonly callsToAction: readonly CtaMatch[];
  /** Catégories détectées, dans l'ordre du lexique. */
  readonly ctaCategories: readonly CtaCategory[];
  readonly promotions: readonly PhraseCount[];
  /** Pourcentages de remise repérés (ex. « -20% »). */
  readonly discounts: readonly string[];
  readonly prices: readonly string[];
  readonly hours: readonly string[];
  readonly openingHours: readonly PhraseCount[];
  readonly trust: readonly PhraseCount[];
  readonly paymentDelivery: readonly PhraseCount[];
  readonly location: readonly PhraseCount[];
  readonly keywords: readonly PhraseCount[];
  /** Mots-clés trouvés ÷ mots-clés fournis × 100 ; null sans mot-clé. */
  readonly keywordCoverage: number | null;
}

export interface TextAnalysisOptions {
  /** Mots-clés métier (secteur, services) recherchés sans tenir compte de la casse ni des accents. */
  readonly keywords?: readonly string[];
}

/** Minuscules puis table de normalisation du lexique (accents, apostrophes, tirets, espaces insécables). */
export function foldText(text: string): string {
  const lower = text.toLowerCase();
  let out = '';
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i]!;
    out += FOLD[ch] ?? ch;
  }
  return out;
}

const ESCAPE_RE = /[.*+?^${}()|[\]\\]/g;

/**
 * Expression → motif : espace = blancs, tiret = tiret/blanc/rien, apostrophe = apostrophe/blanc/rien.
 * `plural` (mots-clés seulement) accepte un « s » ou un « x » final.
 */
export function phraseSource(phrase: string, plural = false): string {
  let src = '';
  for (const ch of phrase) {
    if (ch === ' ') src += '\\s+';
    else if (ch === '-') src += '[-\\s]?';
    else if (ch === "'") src += "['\\s]?";
    else src += ch.replace(ESCAPE_RE, '\\$&');
  }
  return `(?<![\\p{L}\\p{N}])${src}${plural ? '(?:s|x)?' : ''}(?![\\p{L}\\p{N}])`;
}

const phraseCache = new Map<string, RegExp>();
function phraseRegExp(phrase: string, plural = false): RegExp {
  const key = (plural ? 'p:' : 'l:') + phrase;
  let re = phraseCache.get(key);
  if (re === undefined) {
    re = new RegExp(phraseSource(phrase, plural), 'gu');
    phraseCache.set(key, re);
  }
  return re;
}

function countMatches(re: RegExp, text: string): number {
  re.lastIndex = 0;
  let n = 0;
  for (const _ of text.matchAll(re)) n++;
  return n;
}

function countPhrases(phrases: readonly string[], folded: string): PhraseCount[] {
  const out: PhraseCount[] = [];
  for (const phrase of phrases) {
    const occurrences = countMatches(phraseRegExp(phrase), folded);
    if (occurrences > 0) out.push({ phrase, occurrences });
  }
  return out;
}

function uniqueInOrder(values: Iterable<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (!seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

const URL_RE =
  /(?<![\p{L}\p{N}])(?:https?:\/\/|www\.)[^\s<>"«»]+|(?<![\p{L}\p{N}.@/])(?:wa\.me|bit\.ly|linktr\.ee|t\.me|m\.me)\/[^\s<>"«»]*/giu;
const URL_TRAIL_RE = /[.,;:!?)\]}'"»]+$/u;
const EMAIL_RE = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu;
const HASHTAG_RE = /(?<![\p{L}\p{N}_&#])#([\p{L}\p{N}_]+)/gu;
const MENTION_RE = /(?<![\p{L}\p{N}_.@])@([\p{L}\p{N}_.]+)/gu;
const HAS_LETTER_RE = /\p{L}/u;
const PHONE_RE = /(?<![\p{N}+])(?:(?:\+|00)\d{1,3}(?:[\s.-]?\d){7,12}|\d{2}([\s.-]?)\d{2}\1\d{2}\1\d{2})(?![\p{N}])/gu;
const WORD_RE = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const SENTENCE_END_RE = /[.!?…]+(?=\s|$)|\n/gu;
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const UPPER_RE = /\p{Lu}/gu;
const LOWER_RE = /\p{Ll}/gu;
const PRICE_RE =
  /(?<![\p{L}\p{N}])\d+(?:[\s.]\d{3})*(?:,\d+)?\s?(?:f\s?cfa|fcfa|cfa|xof|francs?(?:\s?cfa)?|f|€|eur|euros?|\$|usd)(?![\p{L}\p{N}])/gu;
const DISCOUNT_RE = /(?<![\p{L}\p{N}])-\s?\d{1,2}\s?%|(?<![\p{L}\p{N}])\d{1,2}\s?%\s?(?:de\s)?(?:reduction|remise|off)(?![\p{L}\p{N}])/gu;
const HOUR_RE = /(?<![\p{N}])(?:[01]?\d|2[0-3])\s?(?:heures?|h)\s?(?:[0-5]\d)?(?![\p{L}\p{N}])/gu;
const SPACES_RE = /\s+/gu;

const all = (re: RegExp, text: string): RegExpMatchArray[] => {
  re.lastIndex = 0;
  return [...text.matchAll(re)];
};
const NON_BLANK_RE = /\S/u;
const EDGE_SPACE_RE = /^ | $/gu;
/** Blancs regroupés en une espace, bords retirés (sans String.trim, dont la définition diffère entre Dart et JS). */
export const normalizeSpaces = (s: string): string => s.replace(SPACES_RE, ' ').replace(EDGE_SPACE_RE, '');

function checkText(text: string): void {
  if (typeof text !== 'string') throw new EditorialInputError('le texte doit être une chaîne');
  if (text.length > MAX_TEXT_LENGTH) throw new EditorialInputError(`texte trop long (> ${MAX_TEXT_LENGTH})`);
}

/** Normalise et valide les mots-clés (doublons supprimés après normalisation). */
export function normalizeKeywords(keywords: readonly string[]): string[] {
  if (keywords.length > MAX_KEYWORDS) throw new EditorialInputError(`trop de mots-clés (> ${MAX_KEYWORDS})`);
  const out: string[] = [];
  for (const k of keywords) {
    if (typeof k !== 'string') throw new EditorialInputError('mot-clé invalide');
    const n = normalizeSpaces(foldText(k));
    if (n.length === 0 || n.length > MAX_KEYWORD_LENGTH) throw new EditorialInputError(`mot-clé invalide : « ${k} »`);
    out.push(n);
  }
  return uniqueInOrder(out);
}

/** Analyse déterministe d'un texte (légende, biographie, description). Aucune note n'est attribuée ici. */
export function analyzeText(text: string, options: TextAnalysisOptions = {}): TextAnalysis {
  checkText(text);
  const keywords = normalizeKeywords(options.keywords ?? []);
  const folded = foldText(text);

  const urls = uniqueInOrder(all(URL_RE, text).map((m) => m[0].replace(URL_TRAIL_RE, '')));
  const emails = uniqueInOrder(all(EMAIL_RE, text).map((m) => m[0].toLowerCase()));
  const hashtagMatches = all(HASHTAG_RE, text).filter((m) => HAS_LETTER_RE.test(m[1]!));
  const hashtags = uniqueInOrder(hashtagMatches.map((m) => foldText(m[1]!)));
  const mentions = uniqueInOrder(
    all(MENTION_RE, text)
      .map((m) => foldText(m[1]!.replace(/\.+$/u, '')))
      .filter((m) => HAS_LETTER_RE.test(m)),
  );
  const phones = uniqueInOrder(
    all(PHONE_RE, text).map((m) => {
      const raw = m[0];
      const plus = raw.startsWith('+') || raw.startsWith('00');
      const digits = raw.replace(/\D/gu, '');
      return plus ? '+' + (raw.startsWith('00') ? digits.slice(2) : digits) : digits;
    }),
  );

  // Mots et phrases : sans liens, adresses, hashtags ni mentions.
  let cleaned = text;
  for (const re of [URL_RE, EMAIL_RE, HASHTAG_RE, MENTION_RE]) {
    re.lastIndex = 0;
    cleaned = cleaned.replace(re, ' ');
  }
  const words = countMatches(WORD_RE, cleaned);
  let sentences = 0;
  let longSentences = 0;
  let start = 0;
  const countSegment = (segment: string) => {
    const n = countMatches(WORD_RE, segment);
    if (n > 0) sentences++;
    if (n > LONG_SENTENCE_WORDS) longSentences++;
  };
  for (const m of all(SENTENCE_END_RE, cleaned)) {
    countSegment(cleaned.slice(start, m.index));
    start = m.index! + m[0].length;
  }
  countSegment(cleaned.slice(start));

  let lines = 0;
  for (const line of text.split('\n')) if (NON_BLANK_RE.test(line)) lines++;

  const upper = countMatches(UPPER_RE, text);
  const lower = countMatches(LOWER_RE, text);

  const callsToAction: CtaMatch[] = [];
  const ctaCategories: CtaCategory[] = [];
  for (const category of CTA_CATEGORIES) {
    const found = countPhrases(CTA[category], folded);
    if (found.length > 0) ctaCategories.push(category);
    for (const f of found) callsToAction.push({ category, ...f });
  }

  const keywordCounts: PhraseCount[] = keywords.map((k) => ({ phrase: k, occurrences: countMatches(phraseRegExp(k, true), folded) }));
  const found = keywordCounts.filter((k) => k.occurrences > 0).length;

  return {
    characters: [...text].length,
    words,
    sentences,
    lines,
    averageWordsPerSentence: sentences === 0 ? null : words / sentences,
    longSentences,
    hashtags,
    hashtagOccurrences: hashtagMatches.length,
    mentions,
    urls,
    emails,
    phones,
    emojis: countMatches(EMOJI_RE, text),
    exclamations: [...text].filter((c) => c === '!').length,
    questions: [...text].filter((c) => c === '?').length,
    uppercaseRatio: upper + lower === 0 ? null : (upper / (upper + lower)) * 100,
    callsToAction,
    ctaCategories,
    promotions: countPhrases(PROMOTION, folded),
    discounts: uniqueInOrder(all(DISCOUNT_RE, folded).map((m) => normalizeSpaces(m[0]))),
    prices: uniqueInOrder(all(PRICE_RE, folded).map((m) => normalizeSpaces(m[0]))),
    hours: uniqueInOrder(all(HOUR_RE, folded).map((m) => normalizeSpaces(m[0]))),
    openingHours: countPhrases(OPENING_HOURS, folded),
    trust: countPhrases(TRUST, folded),
    paymentDelivery: countPhrases(PAYMENT_DELIVERY, folded),
    location: countPhrases(LOCATION, folded),
    keywords: keywordCounts,
    keywordCoverage: keywords.length === 0 ? null : (found / keywords.length) * 100,
  };
}
