import {
  analyzeAccount,
  analyzePosts,
  DAY_MS,
  INTERACTION_COMPONENTS,
  interactionsGrowth,
  POST_FORMATS,
  type AccountInput,
  type InteractionComponent,
  type Metric,
  type PostAnalysis,
  type PeriodTotal,
  type PostAnalysisOptions,
  type PostInput,
} from '../src/index.ts';
import { int, mulberry32, pick } from './random.ts';

type Compact = number | { reason: string };
const compact = (metrics: readonly Metric[]): Record<string, Compact> =>
  Object.fromEntries(metrics.map((m) => [m.key, m.reason === null ? m.value! : { reason: m.reason }]));

function compactPosts(r: PostAnalysis) {
  return {
    postCount: r.postCount,
    outsidePeriodCount: r.outsidePeriodCount,
    undatedCount: r.undatedCount,
    weekdayCounts: r.weekdayCounts,
    hourCounts: r.hourCounts,
    formatCounts: r.formatCounts,
    metrics: compact(r.metrics),
    interactionsByFormat: compact(Object.entries(r.interactionsByFormat).map(([f, m]) => ({ ...m, key: f }) as unknown as Metric)),
  };
}

export const PARITY_SEED = 20261201;
export const POST_CASES = 120;
export const ACCOUNT_CASES = 60;
export const GROWTH_CASES = 60;

const OFFSETS = [0, 0, 0, 60, -300, 330, 840, -720];
const isoDay = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);
const maybe = (rand: () => number, p: number, v: () => number): number | null => (rand() < p ? v() : null);

export function randomPeriod(rand: () => number, maxDays = 120): { start: string; end: string } {
  const start = int(rand, 20089, 21184); // 2025-01-01 → 2027-12-31
  return { start: isoDay(start), end: isoDay(start + int(rand, 0, maxDays - 1)) };
}

export function randomScenario(rand: () => number): { posts: PostInput[]; options: PostAnalysisOptions } {
  const period = randomPeriod(rand);
  const startMs = Date.UTC(+period.start.slice(0, 4), +period.start.slice(5, 7) - 1, +period.start.slice(8, 10));
  const endMs = Date.UTC(+period.end.slice(0, 4), +period.end.slice(5, 7) - 1, +period.end.slice(8, 10)) + DAY_MS;
  const comps = INTERACTION_COMPONENTS.filter(() => rand() < 0.7);
  const components: InteractionComponent[] = comps.length > 0 ? [...comps] : ['reactions'];
  const n = int(rand, 0, 30);
  const posts: PostInput[] = [];
  let previous = startMs;
  for (let i = 0; i < n; i++) {
    const ms = rand() < 0.1 ? previous : int(rand, startMs - 2 * DAY_MS, endMs + 2 * DAY_MS);
    previous = ms;
    const metrics = {
      reactions: maybe(rand, 0.9, () => int(rand, 0, 500)),
      comments: maybe(rand, 0.9, () => int(rand, 0, 80)),
      shares: maybe(rand, 0.85, () => int(rand, 0, 40)),
      saves: maybe(rand, 0.8, () => int(rand, 0, 40)),
      reach: maybe(rand, 0.85, () => (rand() < 0.04 ? 0 : int(rand, 1, 6000))),
    };
    posts.push({ id: `p${i}`, publishedAtMs: rand() < 0.05 ? null : ms, format: pick(rand, POST_FORMATS), metrics });
  }
  const options: PostAnalysisOptions = {
    period,
    utcOffsetMinutes: pick(rand, OFFSETS),
    postsComplete: rand() < 0.7,
    ...(rand() < 0.5 ? { interactionComponents: components } : {}),
  };
  return { posts, options };
}

function randomAccount(rand: () => number): AccountInput {
  const count = (p: number) => maybe(rand, p, () => (rand() < 0.08 ? 0 : int(rand, 1, 200_000)));
  return {
    period: randomPeriod(rand),
    followersStart: count(0.85),
    followersEnd: count(0.85),
    reach: count(0.8),
    interactions: count(0.85),
  };
}

function randomGrowth(rand: () => number): { current: PeriodTotal; previous: PeriodTotal } {
  const value = () => maybe(rand, 0.9, () => (rand() < 0.1 ? 0 : int(rand, 1, 50_000)));
  const length = int(rand, 7, 40);
  const start = int(rand, 20089, 21184);
  const previousLength = Math.max(1, length + int(rand, -5, 5));
  return {
    current: { period: { start: isoDay(start), end: isoDay(start + length - 1) }, value: value() },
    previous: { period: { start: isoDay(start - previousLength), end: isoDay(start - 1) }, value: value() },
  };
}

export function buildCorpus() {
  const rand = mulberry32(PARITY_SEED);
  const posts = Array.from({ length: POST_CASES }, (_, id) => {
    const s = randomScenario(rand);
    return { id, ...s, expected: compactPosts(analyzePosts(s.posts, s.options)) };
  });
  const account = Array.from({ length: ACCOUNT_CASES }, (_, id) => {
    const input = randomAccount(rand);
    return { id, input, expected: compact(analyzeAccount(input).metrics) };
  });
  const growth = Array.from({ length: GROWTH_CASES }, (_, id) => {
    const g = randomGrowth(rand);
    return { id, ...g, expected: compact([interactionsGrowth(g.current, g.previous)]).interactions_growth! };
  });
  return { generator: 'mulberry32', seed: PARITY_SEED, posts, account, growth };
}
