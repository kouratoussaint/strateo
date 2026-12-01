import { describe, expect, it } from 'vitest';
import {
  analyzeAccount,
  analyzePosts,
  AnalyticsInputError,
  interactionsGrowth,
  localDay,
  localHour,
  metricOf,
  parseDay,
  weekdayIndex,
  type AccountInput,
  type MetricKey,
  type PeriodTotal,
  type PostAnalysisOptions,
  type PostInput,
} from '../src/index.ts';
import { matches, readJson, type Expected } from './helpers.ts';

interface PostCase {
  id: string;
  posts: PostInput[];
  options: PostAnalysisOptions;
  expected: {
    postCount: number;
    outsidePeriodCount: number;
    undatedCount: number;
    weekdayCounts: number[];
    hourCounts: number[];
    formatCounts: Record<string, number>;
    metrics: Record<MetricKey, Expected>;
    interactionsByFormat: Record<string, Expected>;
  };
}
interface Cases {
  posts: PostCase[];
  errors: { id: string; posts: PostInput[]; options: PostAnalysisOptions }[];
  account: { id: string; input: AccountInput; expected: Record<MetricKey, Expected> }[];
  growth: { id: string; current: PeriodTotal; previous: PeriodTotal; durationTolerance?: number; expected: Expected }[];
  dates: { date: string; day: number; weekday: number }[];
  timestamps: { ms: number; utcOffsetMinutes: number; day: number; hour: number }[];
}

const cases = readJson<Cases>('tests/fixtures/analytics/cases.json');

describe('analyzePosts — oracle indépendant', () => {
  for (const c of cases.posts) {
    it(c.id, () => {
      const r = analyzePosts(c.posts, c.options);
      expect(r.postCount).toBe(c.expected.postCount);
      expect(r.outsidePeriodCount).toBe(c.expected.outsidePeriodCount);
      expect(r.undatedCount).toBe(c.expected.undatedCount);
      expect(r.weekdayCounts).toEqual(c.expected.weekdayCounts);
      expect(r.hourCounts).toEqual(c.expected.hourCounts);
      expect(r.formatCounts).toEqual(c.expected.formatCounts);
      const keys = Object.keys(c.expected.metrics) as MetricKey[];
      expect(r.metrics.map((m) => m.key).sort()).toEqual([...keys].sort());
      for (const key of keys) {
        expect(matches(metricOf(r.metrics, key), c.expected.metrics[key]), `${c.id} ${key}`).toBe(true);
      }
      expect(Object.keys(r.interactionsByFormat).sort()).toEqual(Object.keys(c.expected.interactionsByFormat).sort());
      for (const [f, exp] of Object.entries(c.expected.interactionsByFormat)) {
        expect(matches(r.interactionsByFormat[f as keyof typeof r.interactionsByFormat], exp), `${c.id} ${f}`).toBe(true);
      }
    });
  }
});

describe('entrées invalides rejetées (jamais corrigées)', () => {
  for (const c of cases.errors) {
    it(c.id, () => {
      expect(() => analyzePosts(c.posts, c.options)).toThrow(AnalyticsInputError);
    });
  }
});

describe('analyzeAccount', () => {
  for (const c of cases.account) {
    it(c.id, () => {
      const r = analyzeAccount(c.input);
      for (const [key, exp] of Object.entries(c.expected)) {
        expect(matches(metricOf(r.metrics, key as MetricKey), exp), `${c.id} ${key}`).toBe(true);
      }
    });
  }
});

describe('interactionsGrowth', () => {
  for (const c of cases.growth) {
    it(c.id, () => {
      const options = c.durationTolerance === undefined ? {} : { durationTolerance: c.durationTolerance };
      expect(matches(interactionsGrowth(c.current, c.previous, options), c.expected)).toBe(true);
    });
  }
});

describe('calendrier en arithmétique entière', () => {
  for (const d of cases.dates) {
    it(d.date, () => {
      expect(parseDay(d.date)).toBe(d.day);
      expect(weekdayIndex(d.day)).toBe(d.weekday);
    });
  }
  for (const t of cases.timestamps) {
    it(`${t.ms} ${t.utcOffsetMinutes}`, () => {
      expect(localDay(t.ms, t.utcOffsetMinutes)).toBe(t.day);
      expect(localHour(t.ms, t.utcOffsetMinutes)).toBe(t.hour);
    });
  }
});
