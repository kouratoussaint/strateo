import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  evaluateRules,
  loadRules,
  priorityLevel,
  priorityScore,
  RecommendationInputError,
  RULES_JSON,
  type RecommendationInput,
} from '../src/index.ts';
import { FRAMEWORK } from '../scripts/corpus.ts';
import { readJson } from './helpers.ts';

const base = (over: Partial<RecommendationInput>): RecommendationInput => ({ framework: FRAMEWORK, criteria: {}, facts: {}, ...over });
const ids = (input: RecommendationInput) => evaluateRules(input).recommendations.map((r) => r.ruleId);

describe('priorité (04-score.md)', () => {
  it('formule 0,4/0,3/0,2/0,1 et seuils sur la valeur non arrondie', () => {
    expect(priorityScore({ impact: 80, urgency: 95, ease: 80, affordability: 100 })).toBeCloseTo(86.5, 12);
    expect(priorityScore({ impact: 60, urgency: 50, ease: 95, affordability: 100 })).toBeCloseTo(68, 12);
    expect(priorityLevel(80)).toBe('very_high');
    expect(priorityLevel(79.999)).toBe('high');
    expect(priorityLevel(60)).toBe('high');
    expect(priorityLevel(40)).toBe('medium');
    expect(priorityLevel(39.99)).toBe('low');
  });
});

describe('cas de référence établis à la main', () => {
  const cases = readJson<{ cases: { id: string; input: Omit<RecommendationInput, 'framework'>; expected: { ruleIds: string[]; levels: string[]; suppressed: string[] } }[] }>(
    'tests/fixtures/recommendations/cases.json',
  ).cases;
  for (const c of cases) {
    it(c.id, () => {
      const r = evaluateRules({ framework: FRAMEWORK, ...c.input });
      expect(r.recommendations.map((x) => x.ruleId)).toEqual(c.expected.ruleIds);
      expect(r.recommendations.map((x) => x.priorityLevel)).toEqual(c.expected.levels);
      expect(r.suppressed.map((x) => x.ruleId)).toEqual(c.expected.suppressed);
    });
  }
});

describe('filtres de contexte', () => {
  const complaints = { 'service.unanswered_complaints': { value: 3, evidenceIds: ['c'] } };
  it('dimension de poids nul pour la plateforme : aucune règle (service sur TikTok)', () => {
    expect(ids(base({ facts: complaints }))).toContain('REC_148');
    expect(ids(base({ facts: complaints, platform: 'TikTok' }))).not.toContain('REC_148');
  });
  it('règle réservée à certaines plateformes', () => {
    const facts = { 'profile.cover_present': { value: false, evidenceIds: ['p'] } };
    expect(ids(base({ facts, platform: 'Facebook' }))).toContain('REC_024');
    expect(ids(base({ facts, platform: 'Instagram' }))).not.toContain('REC_024');
  });
  it('secteurs inclus, secteur « general » et secteurs exclus', () => {
    const catalog = { 'commerce.catalog_present': { value: false, evidenceIds: ['p'] } };
    expect(ids(base({ facts: catalog, sector: 'restaurant' }))).toContain('REC_106');
    expect(ids(base({ facts: catalog, sector: 'general' }))).toContain('REC_106');
    expect(ids(base({ facts: catalog, sector: 'institution' }))).not.toContain('REC_106');
    const hours = { 'profile.hours_present': { value: false, evidenceIds: ['p'] } };
    expect(ids(base({ facts: hours, sector: 'createur' }))).not.toContain('REC_034');
  });
  it('critère non applicable : ses règles sont ignorées', () => {
    const facts = { 'profile.hours_present': { value: false, evidenceIds: ['p'] } };
    expect(ids(base({ facts }))).toContain('REC_034');
    expect(ids(base({ facts, criteria: { PROFILE_008: { status: 'not_applicable', score: null } } }))).not.toContain('REC_034');
  });
  it('critère hors périmètre (absent) : pas de conseil « donnée manquante »', () => {
    expect(ids(base({}))).toEqual([]);
    expect(ids(base({ criteria: { SERVICE_002: { status: 'unavailable', score: null } } }))).toEqual(['REC_164']);
  });
  it('dérogations en tête : confidentialité puis erreur grave', () => {
    const r = evaluateRules(
      base({
        facts: {
          'service.unanswered_complaints': { value: 1, evidenceIds: ['a'] },
          'content.personal_data_exposed': { value: true, evidenceIds: ['b'] },
          'profile.contact_channels': { value: 0, evidenceIds: ['c'] },
        },
      }),
    );
    expect(r.recommendations.map((x) => [x.ruleId, x.override])).toEqual([
      ['REC_145', 'confidentiality'],
      ['REC_148', 'critical'],
      ['REC_002', null],
    ]);
  });
});

describe('entrées et règles invalides rejetées', () => {
  const bad: [string, Partial<RecommendationInput>][] = [
    ['critère inconnu', { criteria: { XYZ_001: { status: 'evaluated', score: 50 } } }],
    ['note hors bornes', { criteria: { PROFILE_001: { status: 'evaluated', score: 101 } } }],
    ['note sur un critère N/D', { criteria: { PROFILE_001: { status: 'unavailable', score: 0 } } }],
    ['fait inconnu', { facts: { 'profile.inconnu': { value: 1 } } }],
    ['fait de mauvais type', { facts: { 'profile.bio_present': { value: 1 } } }],
    ['plateforme inconnue', { platform: 'Snapchat' }],
  ];
  for (const [name, over] of bad) {
    it(name, () => {
      expect(() => evaluateRules(base(over))).toThrow(RecommendationInputError);
    });
  }
  it('jeu de règles mal formé', () => {
    const data = JSON.parse(RULES_JSON) as { rules: Record<string, unknown>[] };
    const broken = structuredClone(data);
    broken.rules[0]!.when = { fact: 'profile.bio_present', op: 'lt' };
    expect(() => loadRules(JSON.stringify(broken))).toThrow(RecommendationInputError);
    const dup = structuredClone(data);
    dup.rules[1]!.id = 'REC_001';
    expect(() => loadRules(JSON.stringify(dup))).toThrow(RecommendationInputError);
    const prio = structuredClone(data);
    (prio.rules[0]!.priority as Record<string, number>).impact = 101;
    expect(() => loadRules(JSON.stringify(prio))).toThrow(RecommendationInputError);
  });
  it('les données intégrées correspondent au référentiel JSON', () => {
    const file = readJson<{ rules: unknown[] }>('frameworks/recommendation-rules.json');
    expect(DEFAULT_RULES.rules).toEqual(file.rules);
  });
});
