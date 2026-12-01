import { DAY_MS, checkOffset, localDay, localHour, resolvePeriod, weekdayIndex } from './dates.ts';
import { available, unavailable } from './definitions.ts';
import { checkCount } from './rates.ts';
import {
  AnalyticsInputError,
  INTERACTION_COMPONENTS,
  POST_FORMATS,
  type InteractionComponent,
  type Metric,
  type PostAnalysis,
  type PostAnalysisOptions,
  type PostFormat,
  type PostInput,
} from './types.ts';

interface DatedPost {
  readonly id: string;
  readonly ms: number;
  readonly day: number;
  readonly format: PostFormat;
  /** null = au moins une composante retenue manque. */
  readonly interactions: number | null;
  readonly reach: number | null;
}

function checkComponents(components: readonly InteractionComponent[]): readonly InteractionComponent[] {
  if (components.length === 0) throw new AnalyticsInputError('au moins une composante d’interaction est requise');
  const seen = new Set<string>();
  for (const c of components) {
    if (!(INTERACTION_COMPONENTS as readonly string[]).includes(c)) {
      throw new AnalyticsInputError(`composante inconnue : ${String(c)}`);
    }
    if (seen.has(c)) throw new AnalyticsInputError(`composante en double : ${c}`);
    seen.add(c);
  }
  return components;
}

function postInteractions(post: PostInput, components: readonly InteractionComponent[]): number | null {
  let total = 0;
  let complete = true;
  for (const c of components) {
    const v = checkCount(`${post.id}.${c}`, post.metrics?.[c]);
    if (v === null) complete = false;
    else total += v;
  }
  return complete ? total : null;
}

/** Ordre total (horodatage puis identifiant) : le tri ne dépend pas de la stabilité de l'algorithme. */
function compareDated(a: DatedPost, b: DatedPost): number {
  if (a.ms !== b.ms) return a.ms < b.ms ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * Analyse des publications d'une période : volume, rythme, régularité, formats et interactions.
 * Une liste incomplète (échantillon) rend N/D toutes les mesures de volume et de rythme.
 */
export function analyzePosts(posts: readonly PostInput[], options: PostAnalysisOptions): PostAnalysis {
  const offset = options.utcOffsetMinutes ?? 0;
  checkOffset(offset);
  const complete = options.postsComplete ?? false;
  const components = checkComponents(options.interactionComponents ?? INTERACTION_COMPONENTS);
  const { startDay, endDay, days } = resolvePeriod(options.period);

  const ids = new Set<string>();
  const dated: DatedPost[] = [];
  let undated = 0;
  let outside = 0;
  for (const post of posts) {
    if (typeof post.id !== 'string' || post.id.length === 0) throw new AnalyticsInputError('identifiant vide');
    if (ids.has(post.id)) throw new AnalyticsInputError(`publication en double : ${post.id}`);
    ids.add(post.id);
    if (!(POST_FORMATS as readonly string[]).includes(post.format)) {
      throw new AnalyticsInputError(`format inconnu : ${String(post.format)}`);
    }
    const interactions = postInteractions(post, components);
    const reach = checkCount(`${post.id}.reach`, post.metrics?.reach);
    if (post.publishedAtMs === null) {
      undated++;
      continue;
    }
    if (!Number.isSafeInteger(post.publishedAtMs) || post.publishedAtMs < 0) {
      throw new AnalyticsInputError(`horodatage invalide : ${post.id}`);
    }
    const day = localDay(post.publishedAtMs, offset);
    if (day < startDay || day > endDay) {
      outside++;
      continue;
    }
    dated.push({ id: post.id, ms: post.publishedAtMs, day, format: post.format, interactions, reach });
  }
  dated.sort(compareDated);

  const n = dated.length;
  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
  const hourCounts = Array.from({ length: 24 }, () => 0);
  const formatCounts = Object.fromEntries(POST_FORMATS.map((f) => [f, 0])) as Record<PostFormat, number>;
  for (const p of dated) {
    weekdayCounts[weekdayIndex(p.day)]! += 1;
    hourCounts[localHour(p.ms, offset)]! += 1;
    formatCounts[p.format] += 1;
  }

  const metrics: Metric[] = [];
  // Volume et rythme : uniquement sur une liste complète.
  if (!complete) {
    for (const key of [
      'post_count',
      'posting_frequency',
      'active_weeks_ratio',
      'longest_gap_days',
      'days_since_last_post',
      'interval_variation',
    ] as const) {
      metrics.push(unavailable(key, 'incomplete_post_list'));
    }
  } else {
    metrics.push(available('post_count', n));
    metrics.push(available('posting_frequency', (n / days) * 7));
    const blocks = Math.ceil(days / 7);
    const active = new Set<number>();
    for (const p of dated) active.add(Math.floor((p.day - startDay) / 7));
    metrics.push(available('active_weeks_ratio', (active.size / blocks) * 100));
    if (n === 0) {
      metrics.push(available('longest_gap_days', days));
      metrics.push(unavailable('days_since_last_post', 'no_posts'));
    } else {
      const first = dated[0]!.day;
      const last = dated[n - 1]!.day;
      let gap = Math.max(first - startDay, endDay - last);
      for (let i = 1; i < n; i++) gap = Math.max(gap, dated[i]!.day - dated[i - 1]!.day - 1);
      metrics.push(available('longest_gap_days', gap));
      metrics.push(available('days_since_last_post', endDay - last));
    }
    metrics.push(intervalVariation(dated));
  }

  metrics.push(formatDiversity(formatCounts, n));

  const missingComponent = dated.some((p) => p.interactions === null);
  let interactionSum = 0;
  for (const p of dated) interactionSum += p.interactions ?? 0;
  if (!complete) metrics.push(unavailable('interactions_total', 'incomplete_post_list'));
  else if (missingComponent) metrics.push(unavailable('interactions_total', 'missing_component'));
  else metrics.push(available('interactions_total', interactionSum));

  if (n === 0) metrics.push(unavailable('mean_interactions_per_post', 'no_posts'));
  else if (missingComponent) metrics.push(unavailable('mean_interactions_per_post', 'missing_component'));
  else metrics.push(available('mean_interactions_per_post', interactionSum / n));

  metrics.push(meanRateByReach(dated, missingComponent));

  const interactionsByFormat: Partial<Record<PostFormat, Metric>> = {};
  for (const f of POST_FORMATS) {
    const group = dated.filter((p) => p.format === f);
    if (group.length === 0) continue;
    if (group.some((p) => p.interactions === null)) {
      interactionsByFormat[f] = unavailable('mean_interactions_per_post', 'missing_component');
      continue;
    }
    let s = 0;
    for (const p of group) s += p.interactions!;
    interactionsByFormat[f] = available('mean_interactions_per_post', s / group.length);
  }

  return {
    period: options.period,
    days,
    utcOffsetMinutes: offset,
    postsComplete: complete,
    interactionComponents: [...components],
    postCount: n,
    outsidePeriodCount: outside,
    undatedCount: undated,
    weekdayCounts,
    hourCounts,
    formatCounts,
    metrics,
    interactionsByFormat,
  };
}

function intervalVariation(dated: readonly DatedPost[]): Metric {
  const n = dated.length;
  if (n < 3) return unavailable('interval_variation', 'insufficient_posts');
  const intervals: number[] = [];
  for (let i = 1; i < n; i++) intervals.push((dated[i]!.ms - dated[i - 1]!.ms) / DAY_MS);
  let sum = 0;
  for (const x of intervals) sum += x;
  const mean = sum / intervals.length;
  if (mean === 0) return unavailable('interval_variation', 'zero_denominator');
  let sq = 0;
  for (const x of intervals) sq += (x - mean) * (x - mean);
  return available('interval_variation', (Math.sqrt(sq / intervals.length) / mean) * 100);
}

function formatDiversity(counts: Readonly<Record<PostFormat, number>>, n: number): Metric {
  if (n === 0) return unavailable('format_diversity', 'no_posts');
  let concentration = 0;
  for (const f of POST_FORMATS) {
    const p = counts[f] / n;
    concentration += p * p;
  }
  return available('format_diversity', (1 - concentration) * 100);
}

function meanRateByReach(dated: readonly DatedPost[], missingComponent: boolean): Metric {
  const key = 'mean_engagement_rate_reach_per_post';
  if (dated.length === 0) return unavailable(key, 'no_posts');
  if (missingComponent) return unavailable(key, 'missing_component');
  if (dated.some((p) => p.reach === null)) return unavailable(key, 'missing_value');
  if (dated.some((p) => p.reach === 0)) return unavailable(key, 'zero_denominator');
  let s = 0;
  for (const p of dated) s += (p.interactions! / p.reach!) * 100;
  return available(key, s / dated.length);
}

/** Recherche d'une mesure par clé. */
export function metricOf(metrics: readonly Metric[], key: Metric['key']): Metric | undefined {
  return metrics.find((m) => m.key === key);
}
