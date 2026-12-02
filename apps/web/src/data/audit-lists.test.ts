import { describe, expect, it } from 'vitest';
import {
  filterAdvice,
  filterAudits,
  hasFilters,
  latestAuditPerWorkspace,
  NO_ADVICE_FILTERS,
  NO_AUDIT_FILTERS,
  workspaceFilterOptions,
} from './audit-lists';
import type { AdviceItem, AuditListItem } from './audits';

const audit = (id: string, workspaceId: string, extra: Partial<AuditListItem> = {}): AuditListItem => ({
  id,
  workspaceId,
  workspaceName: workspaceId === 'w1' ? 'Maquis Le Baobab' : 'Boutique Awa',
  workspaceArchived: false,
  type: 'profile',
  platform: 'Instagram',
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  status: 'completed',
  completedAt: '2026-12-01T10:00:00Z',
  scoreStatus: 'published',
  globalScore: 60,
  coverage: 70,
  ...extra,
});

const advice = (id: string, extra: Partial<AdviceItem> = {}): AdviceItem => ({
  id,
  auditId: 'a1',
  workspaceId: 'w1',
  criterionId: null,
  ruleId: null,
  observation: 'Constat',
  action: 'Action',
  priority: 50,
  priorityLevel: 'medium',
  costFcfa: null,
  effort: 'low',
  kpi: null,
  basis: null,
  status: 'open',
  ...extra,
});

describe('dernier audit terminé de chaque espace (Conseils)', () => {
  it('retient le plus récent par date de fin, quel que soit l’ordre reçu', () => {
    const list = [
      audit('ancien', 'w1', { completedAt: '2026-11-02T08:00:00Z' }),
      audit('recent', 'w1', { completedAt: '2026-12-01T08:00:00+00:00' }),
      audit('autre', 'w2'),
    ];
    expect(latestAuditPerWorkspace(list).map((a) => a.id)).toEqual(['autre', 'recent']);
    expect(latestAuditPerWorkspace([...list].reverse()).map((a) => a.id)).toEqual(['autre', 'recent']);
  });

  it('ignore les espaces archivés et les audits non terminés ; un audit partiel compte', () => {
    const list = [
      audit('archive', 'w1', { workspaceArchived: true }),
      audit('brouillon', 'w2', { status: 'draft', completedAt: '2026-12-02T08:00:00Z' }),
      audit('echec', 'w2', { status: 'failed', completedAt: '2026-12-02T09:00:00Z' }),
      audit('partiel', 'w2', { status: 'partial', completedAt: '2026-11-20T08:00:00Z' }),
    ];
    expect(latestAuditPerWorkspace(list).map((a) => a.id)).toEqual(['partiel']);
  });

  it('se rabat sur la fin de période si la date de fin d’audit manque', () => {
    const list = [audit('a', 'w1', { completedAt: null, periodEnd: '2026-10-31' }), audit('b', 'w1', { completedAt: '2026-11-01T00:00:00Z' })];
    expect(latestAuditPerWorkspace(list).map((a) => a.id)).toEqual(['b']);
    expect(latestAuditPerWorkspace([])).toEqual([]);
  });
});

describe('filtres', () => {
  it('options d’espace uniques, triées, « Tous les espaces » en premier', () => {
    expect(workspaceFilterOptions([audit('a', 'w1'), audit('b', 'w2'), audit('c', 'w1')])).toEqual([
      { value: '', label: 'Tous les espaces' },
      { value: 'w2', label: 'Boutique Awa' },
      { value: 'w1', label: 'Maquis Le Baobab' },
    ]);
  });

  it('audits par espace et par type ; aucun filtre = tout', () => {
    const list = [audit('a', 'w1'), audit('b', 'w2', { type: 'full' }), audit('c', 'w1', { type: 'full' })];
    expect(filterAudits(list, NO_AUDIT_FILTERS)).toHaveLength(3);
    expect(filterAudits(list, { workspaceId: 'w1', type: '' }).map((a) => a.id)).toEqual(['a', 'c']);
    expect(filterAudits(list, { workspaceId: 'w1', type: 'full' }).map((a) => a.id)).toEqual(['c']);
    expect(filterAudits(list, { workspaceId: '', type: 'visual' })).toEqual([]);
  });

  it('conseils par espace, priorité, effort et état, cumulables', () => {
    const items = [
      advice('r1'),
      advice('r2', { workspaceId: 'w2', priorityLevel: 'very_high', effort: 'high' }),
      advice('r3', { priorityLevel: 'very_high', status: 'accepted' }),
      advice('r4', { priorityLevel: null, effort: null }),
    ];
    expect(filterAdvice(items, NO_ADVICE_FILTERS)).toHaveLength(4);
    expect(filterAdvice(items, { ...NO_ADVICE_FILTERS, priority: 'very_high' }).map((r) => r.id)).toEqual(['r2', 'r3']);
    expect(filterAdvice(items, { ...NO_ADVICE_FILTERS, priority: 'very_high', workspaceId: 'w1' }).map((r) => r.id)).toEqual(['r3']);
    expect(filterAdvice(items, { ...NO_ADVICE_FILTERS, effort: 'low' }).map((r) => r.id)).toEqual(['r1', 'r3']);
    expect(filterAdvice(items, { ...NO_ADVICE_FILTERS, status: 'accepted' }).map((r) => r.id)).toEqual(['r3']);
    expect(filterAdvice(items, { ...NO_ADVICE_FILTERS, status: 'done' })).toEqual([]);
  });

  it('détecte un filtre actif', () => {
    expect(hasFilters(NO_AUDIT_FILTERS)).toBe(false);
    expect(hasFilters(NO_ADVICE_FILTERS)).toBe(false);
    expect(hasFilters({ ...NO_ADVICE_FILTERS, effort: 'high' })).toBe(true);
    expect(hasFilters({ workspaceId: 'w1', type: '' })).toBe(true);
  });
});
