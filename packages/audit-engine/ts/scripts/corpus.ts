import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Framework } from '@strateo/score-engine';
import { runCoreAudit, type AuditData, type AuditType, type CoreAuditResult, type PostRecord } from '../src/index.ts';
import { int, mulberry32, pick } from './random.ts';

export const PARITY_SEED = 20261201;
export const CASES = 60;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const FRAMEWORK = JSON.parse(readFileSync(join(root, 'frameworks/reference.json'), 'utf8')) as Framework;

const TYPES: AuditType[] = ['full', 'full', 'profile', 'visual', 'text', 'performance', 'creative_ad', 'prospect'];
const PLATFORMS = [null, 'Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube'];
const SECTORS = [null, 'mode', 'restaurant', 'createur', 'general', 'services'];
const FORMATS = ['image', 'carousel', 'video', 'reel', 'text', 'link'] as const;
const CAPTIONS = [
  'Nouvelle collection ! #Mode #Ouaga', 'Commandez vite au 70 12 34 56. Prix : 15 000 FCFA', 'Quelle couleur préférez-vous ?',
  'PROMO -20% ce week-end, livraison gratuite', 'Ouvert du lundi au samedi de 8h à 18h', 'Merci pour votre confiance',
  'Formation en couture : inscriptions ouvertes', 'SATISFAIT OU REMBOURSÉ', '', 'Réservez sur WhatsApp wa.me/22670000000',
];
const BIOS = [null, '', 'Couture sur mesure à Ouagadougou. Commandez sur WhatsApp !', 'Restaurant', 'Formations certifiantes, contact@ecole.bf'];
const maybe = <T>(rand: () => number, p: number, v: () => T): T | undefined => (rand() < p ? v() : undefined);

export function randomAudit(rand: () => number): AuditData {
  const n = int(rand, 0, 14);
  const start = Date.UTC(2026, 10, 1);
  const items: PostRecord[] = Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    publishedAtMs: rand() < 0.05 ? null : start + int(rand, -2, 31) * 86_400_000 + int(rand, 0, 86_399) * 1000,
    format: pick(rand, FORMATS),
    metrics: {
      reactions: rand() < 0.9 ? int(rand, 0, 200) : null,
      comments: int(rand, 0, 40),
      shares: int(rand, 0, 20),
      saves: int(rand, 0, 20),
      reach: rand() < 0.8 ? int(rand, 1, 3000) : null,
    },
    ...(rand() < 0.85 ? { caption: pick(rand, CAPTIONS) } : {}),
    ...(rand() < 0.5 ? { altText: rand() < 0.5 ? 'Photo du produit' : null } : {}),
  }));
  const ev = (id: string) => ({ id, source: pick(rand, ['export', 'screenshot', 'manual_entry', 'api'] as const) });
  const data: AuditData = {
    type: pick(rand, TYPES),
    platform: pick(rand, PLATFORMS),
    sector: pick(rand, SECTORS),
    period: { start: '2026-11-01', end: '2026-11-30' },
    ...(rand() < 0.6 ? { keywords: ['pagne', 'couture', 'livraison'].filter(() => rand() < 0.7) } : {}),
    ...(rand() < 0.7 ? { brand: { ...ev('kit'), name: 'Atelier Awa', colors: rand() < 0.7 ? ['#6540F5'] : [], fonts: rand() < 0.5 ? ['Inter'] : [] } } : {}),
    ...(rand() < 0.6
      ? { objectives: { ...ev('obj'), postsPerWeek: rand() < 0.7 ? int(rand, 1, 7) : null, engagementRateReach: rand() < 0.5 ? int(rand, 1, 10) : null } }
      : {}),
    ...(rand() < 0.8
      ? {
          profile: {
            ...ev('profil'),
            ...(rand() < 0.8 ? { name: rand() < 0.8 ? pick(rand, ['Atelier Awa', 'atelier  AWA', 'Autre nom']) : null } : {}),
            ...(rand() < 0.8 ? { bio: pick(rand, BIOS) } : {}),
            ...(rand() < 0.7 ? { contactText: rand() < 0.7 ? '+226 70 12 34 56' : null } : {}),
            ...(rand() < 0.6 ? { location: rand() < 0.5 ? 'Gounghin' : null } : {}),
            ...(rand() < 0.6 ? { hours: rand() < 0.5 ? '8h-18h' : null } : {}),
            ...(rand() < 0.6 ? { links: rand() < 0.5 ? ['https://boutique.bf'] : [] } : {}),
            ...(rand() < 0.7 ? { photoPresent: rand() < 0.8 } : {}),
            ...(rand() < 0.5 ? { coverPresent: rand() < 0.5 } : {}),
            ...(rand() < 0.5 ? { servicesDescribed: rand() < 0.5, catalogPresent: rand() < 0.5, faqPresent: rand() < 0.5 } : {}),
          },
        }
      : {}),
    ...(rand() < 0.8 ? { posts: { ...ev('export'), complete: rand() < 0.7, items } } : {}),
    ...(rand() < 0.6
      ? {
          account: {
            ...ev('stats'),
            followersStart: maybe(rand, 0.8, () => int(rand, 0, 5000)) ?? null,
            followersEnd: maybe(rand, 0.8, () => int(rand, 1, 5000)) ?? null,
            reach: maybe(rand, 0.8, () => int(rand, 0, 20000)) ?? null,
            interactions: maybe(rand, 0.8, () => int(rand, 0, 2000)) ?? null,
          },
        }
      : {}),
    ...(rand() < 0.4 ? { previous: { ...ev('prec'), period: { start: '2026-10-01', end: '2026-10-31' }, interactions: maybe(rand, 0.9, () => int(rand, 0, 2000)) ?? null } } : {}),
    ...(rand() < 0.5
      ? {
          images: Array.from({ length: int(rand, 1, 4) }, (_, i) => ({
            ...ev(`img${i}`),
            brandCoverage: rand() < 0.7 ? int(rand, 0, 100) : null,
            darkClipping: int(rand, 0, 30),
            lightClipping: int(rand, 0, 30),
            formats: rand() < 0.6 ? [{ platform: pick(rand, ['Instagram', 'Facebook', 'TikTok']), meetsRecommendedSize: rand() < 0.6 }] : [],
          })),
        }
      : {}),
    ...(rand() < 0.4
      ? { textRegions: Array.from({ length: int(rand, 1, 3) }, (_, i) => ({ ...ev(`zone${i}`), ratio: 1 + rand() * 15, separable: rand() < 0.85 })) }
      : {}),
    ...(rand() < 0.4
      ? {
          manualFacts: [
            { id: 'saisie', source: 'manual_entry' as const, key: 'service.response_rate', value: int(rand, 0, 100) },
            { id: 'saisie', source: 'manual_entry' as const, key: 'service.unanswered_complaints', value: int(rand, 0, 2) },
          ],
        }
      : {}),
    ...(rand() < 0.4 ? { assessments: [{ id: 'revue', source: 'manual_entry' as const, criterionId: 'CONTENT_001', score: pick(rand, [0, 25, 50, 75, 100] as const) }] } : {}),
  };
  return data;
}

export function compact(r: CoreAuditResult) {
  return {
    finalStatus: r.finalStatus,
    scope: r.scope,
    facts: Object.fromEntries(Object.entries(r.facts).map(([k, v]) => [k, [v.value, v.evidenceIds ?? []]])),
    criteria: r.criteria.map((c) => [c.criterionId, c.status, c.score, c.origin, c.band, c.evidenceIds, c.missing]),
    score: { status: r.score.status, globalScore: r.score.globalScore, coverage: r.score.coverage, reliability: r.score.reliability },
    recommendations: r.recommendations.recommendations.map((x) => [x.ruleId, x.priority, x.evidenceIds]),
    suppressed: r.recommendations.suppressed.map((s) => s.ruleId),
  };
}

export function buildCorpus() {
  const rand = mulberry32(PARITY_SEED);
  const cases = Array.from({ length: CASES }, (_, id) => {
    const data = randomAudit(rand);
    return { id, data, expected: compact(runCoreAudit(FRAMEWORK, data)) };
  });
  return { generator: 'mulberry32', seed: PARITY_SEED, cases };
}
