import { metricOf, type AccountAnalysis, type MetricKey, type PostAnalysis } from '@strateo/analytics-engine';
import { foldText, normalizeSpaces, type TextAnalysis, type TextsAnalysis } from '@strateo/editorial-engine';
import type { FactDefinition, FactValue } from '@strateo/recommendation-engine';
import type { ImageAnalysis } from '@strateo/visual-engine';
import { parseDecimal } from './parse';

/**
 * Faits déduits des mesures du laboratoire pour essayer les recommandations.
 *
 * Provisoire et volontairement restreint : seuls les faits dont la définition du catalogue
 * (frameworks/fact-catalog.json) correspond exactement à une mesure d'un moteur sont repris.
 * Un fait non mesuré reste N/D : il n'est jamais remplacé par 0 ni par « non ».
 * La référence sera le pipeline d'audit (phase 8), qui reprendra ces correspondances avec la parité Dart.
 */
export type FactOrigin = 'texte' | 'image' | 'statistiques' | 'saisie';

export interface DerivedFact {
  readonly key: string;
  readonly value: number | boolean;
  readonly origin: Exclude<FactOrigin, 'saisie'>;
}

/** Seuil de la convention « plus de 20 % des pixels écrêtés » (fait visual.clipped_share). */
export const CLIPPED_SHARE_THRESHOLD = 20;
/** « Écrite à plus de 50 % en capitales » (fait content.uppercase_heavy_share). */
export const UPPERCASE_HEAVY_THRESHOLD = 50;

const share = (n: number, d: number): number => (n / d) * 100;

function push(out: DerivedFact[], key: string, value: number | boolean | null, origin: DerivedFact['origin']): void {
  if (value !== null) out.push({ key, value, origin });
}

/** Légendes d'une période : parts calculées sur les légendes non vides, comme analyzeTexts. */
export function factsFromCaptions(texts: readonly string[], analysis: TextsAnalysis): DerivedFact[] {
  const items = analysis.items.filter((_, i) => normalizeSpaces(foldText(texts[i] ?? '')).length > 0);
  const out: DerivedFact[] = [];
  if (items.length === 0) return out;
  const part = (test: (a: TextAnalysis) => boolean) => share(items.filter(test).length, items.length);
  push(out, 'commerce.cta_share', analysis.shareWithCta, 'texte');
  push(out, 'content.question_share', analysis.shareWithQuestion, 'texte');
  push(out, 'content.duplicate_share', analysis.duplicateShare, 'texte');
  push(out, 'seo.hashtag_share', analysis.shareWithHashtags, 'texte');
  push(out, 'seo.mean_hashtags', analysis.meanHashtags, 'texte');
  push(out, 'seo.post_keyword_coverage', analysis.keywordCoverage, 'texte');
  push(
    out,
    'content.uppercase_heavy_share',
    part((a) => a.uppercaseRatio !== null && a.uppercaseRatio > UPPERCASE_HEAVY_THRESHOLD),
    'texte',
  );
  push(out, 'content.long_sentence_share', part((a) => a.longSentences > 0), 'texte');
  push(out, 'commerce.price_share', part((a) => a.prices.length > 0), 'texte');
  push(out, 'commerce.trust_signal_share', part((a) => a.trust.length > 0), 'texte');
  push(out, 'seo.location_mention_share', part((a) => a.location.length > 0), 'texte');
  return out;
}

/** Biographie du profil (texte non vide seulement). */
export function factsFromBio(bio: TextAnalysis): DerivedFact[] {
  const out: DerivedFact[] = [];
  if (bio.characters === 0) return out;
  push(out, 'profile.bio_words', bio.words, 'texte');
  push(out, 'profile.bio_has_cta', bio.ctaCategories.length > 0, 'texte');
  push(out, 'profile.bio_keyword_coverage', bio.keywordCoverage, 'texte');
  return out;
}

/** Visuels analysés ensemble : parts sur le nombre d'images. */
export function factsFromImages(images: readonly ImageAnalysis[]): DerivedFact[] {
  const out: DerivedFact[] = [];
  if (images.length === 0) return out;
  const clipped = images.filter((a) => a.darkClipping + a.lightClipping > CLIPPED_SHARE_THRESHOLD).length;
  push(out, 'visual.clipped_share', share(clipped, images.length), 'image');
  const coverages = images.map((a) => a.brandCoverage).filter((c): c is number => c !== null);
  if (coverages.length > 0) {
    push(out, 'visual.brand_coverage', coverages.reduce((s, c) => s + c, 0) / coverages.length, 'image');
  }
  return out;
}

const POST_METRIC_FACTS: readonly (readonly [MetricKey, string])[] = [
  ['posting_frequency', 'regularity.posting_frequency'],
  ['active_weeks_ratio', 'regularity.active_weeks_ratio'],
  ['days_since_last_post', 'regularity.days_since_last_post'],
  ['longest_gap_days', 'regularity.longest_gap_days'],
];

/** Statistiques : seules les métriques disponibles (jamais N/D) deviennent des faits. */
export function factsFromStats(posts: PostAnalysis | null, account: AccountAnalysis | null): DerivedFact[] {
  const out: DerivedFact[] = [];
  if (posts !== null) {
    for (const [metric, key] of POST_METRIC_FACTS) push(out, key, metricOf(posts.metrics, metric)?.value ?? null, 'statistiques');
  }
  if (account !== null) {
    push(out, 'engagement.audience_growth', metricOf(account.metrics, 'audience_growth')?.value ?? null, 'statistiques');
  }
  return out;
}

/** Saisie d'un fait dans le laboratoire. `exact` conserve la valeur non arrondie d'un fait calculé. */
export interface FactEntry {
  /** Booléen : 'true', 'false' ou '' (N/D). Nombre : texte saisi, '' = N/D. */
  readonly raw: string;
  readonly origin: FactOrigin;
  readonly exact?: number | boolean;
}

export type FactEntries = Readonly<Record<string, FactEntry>>;

export interface FactsBuild {
  readonly facts: Record<string, FactValue>;
  readonly errors: Readonly<Record<string, string>>;
}

const RAW_NUMBER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, useGrouping: false });

/** Reprend des faits calculés : la valeur exacte est conservée, le champ affiche un arrondi lisible. */
export function applyDerived(entries: FactEntries, derived: readonly DerivedFact[]): Record<string, FactEntry> {
  const next: Record<string, FactEntry> = { ...entries };
  for (const f of derived) {
    next[f.key] = {
      raw: typeof f.value === 'boolean' ? String(f.value) : RAW_NUMBER.format(f.value),
      origin: f.origin,
      exact: f.value,
    };
  }
  return next;
}

/** Convertit les saisies en faits du moteur. Chaque fait porte une preuve « labo:<origine> ». */
export function buildFacts(entries: FactEntries, catalog: ReadonlyMap<string, FactDefinition>): FactsBuild {
  const facts: Record<string, FactValue> = {};
  const errors: Record<string, string> = {};
  for (const [key, entry] of Object.entries(entries)) {
    const def = catalog.get(key);
    if (def === undefined) continue;
    const evidenceIds = [`labo:${entry.origin}`];
    if (entry.exact !== undefined) {
      facts[key] = { value: entry.exact, evidenceIds };
      continue;
    }
    if (def.type === 'boolean') {
      if (entry.raw === 'true' || entry.raw === 'false') facts[key] = { value: entry.raw === 'true', evidenceIds };
      continue;
    }
    const parsed = parseDecimal(entry.raw);
    if (parsed.error !== null) errors[key] = parsed.error;
    else if (parsed.value !== null) facts[key] = { value: parsed.value, evidenceIds };
  }
  return { facts, errors };
}
