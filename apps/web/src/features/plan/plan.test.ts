import { describe, expect, it } from 'vitest';
import { PLAN_HORIZON_DAYS, planFromRecommendations } from '../../audit/plan';
import type { StoredRecommendation } from '../../data/audits';
import { planProgress, sortTasks, type ActionTask } from '../../data/plans';

const rec = (id: string, priorityLevel: StoredRecommendation['priorityLevel'], extra: Partial<StoredRecommendation> = {}): StoredRecommendation => ({
  id,
  criterionId: null,
  ruleId: null,
  observation: `Observation ${id}`,
  action: `Action ${id}`,
  priority: null,
  priorityLevel,
  costFcfa: null,
  effort: null,
  kpi: null,
  basis: null,
  status: 'open',
  ...extra,
});

const task = (id: string, status: ActionTask['status'], dueAt: string | null, priorityLevel: ActionTask['priorityLevel'] = null): ActionTask => ({
  id,
  recommendationId: null,
  title: id,
  description: null,
  status,
  priorityLevel,
  dueAt,
  completedAt: null,
  version: 1,
});

describe('plan d’action', () => {
  it('une tâche par recommandation retenue, échéance selon la priorité, à midi UTC', () => {
    let n = 0;
    const plan = planFromRecommendations({
      planId: 'p1',
      workspaceId: 'w1',
      auditId: 'a1',
      recommendations: [rec('r1', 'very_high', { kpi: 'Clics WhatsApp' }), rec('r2', 'high'), rec('r3', 'medium'), rec('r4', 'low'), rec('r5', null)],
      selected: new Set(['r1', 'r2', 'r3', 'r4', 'r5']),
      nowMs: Date.parse('2026-12-02T22:30:00Z'),
      newId: () => `t${++n}`,
    });
    expect(plan).toMatchObject({ id: 'p1', workspaceId: 'w1', auditId: 'a1', horizonDays: PLAN_HORIZON_DAYS });
    expect(plan.tasks.map((t) => t.dueAt)).toEqual([
      '2026-12-09T12:00:00.000Z',
      '2026-12-16T12:00:00.000Z',
      '2026-12-23T12:00:00.000Z',
      '2027-01-01T12:00:00.000Z',
      '2027-01-01T12:00:00.000Z',
    ]);
    expect(plan.tasks[0]).toMatchObject({ id: 't1', recommendationId: 'r1', title: 'Observation r1', description: 'Action r1\nIndicateur de suivi : Clics WhatsApp' });
    expect(plan.tasks[4]?.priorityLevel).toBeNull();
  });

  it('seules les recommandations cochées deviennent des tâches', () => {
    const plan = planFromRecommendations({
      planId: 'p1',
      workspaceId: 'w1',
      auditId: 'a1',
      recommendations: [rec('r1', 'high'), rec('r2', 'low')],
      selected: new Set(['r2']),
      nowMs: 0,
      newId: () => 'x',
    });
    expect(plan.tasks.map((t) => t.recommendationId)).toEqual(['r2']);
  });

  it('progression réelle : les tâches abandonnées ne comptent pas, aucun pourcentage inventé', () => {
    expect(planProgress([])).toEqual({ done: 0, total: 0 });
    expect(planProgress([task('a', 'done', null), task('b', 'todo', null), task('c', 'cancelled', null), task('d', 'in_progress', null)])).toEqual({ done: 1, total: 3 });
  });

  it('tri par échéance puis priorité ; sans échéance en dernier', () => {
    const sorted = sortTasks([
      task('sans', 'todo', null, 'very_high'),
      task('tard', 'todo', '2026-12-30T12:00:00Z', 'very_high'),
      task('tot-basse', 'todo', '2026-12-09T12:00:00Z', 'low'),
      task('tot-haute', 'todo', '2026-12-09T12:00:00Z', 'high'),
    ]);
    expect(sorted.map((t) => t.id)).toEqual(['tot-haute', 'tot-basse', 'tard', 'sans']);
  });
});
