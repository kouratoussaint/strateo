import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { createSupabasePlanRepository, dueLabel, OPEN_TASKS_MAX, planFromNew } from './plans';
import { DataError } from './profiles';

/** Client PostgREST minimal : enregistre chaque appel et renvoie le résultat prévu. */
function stubClient(result: { data: unknown; error: unknown }) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'update', 'order', 'limit', 'in']) {
    builder[m] = (...args: unknown[]) => (calls.push([m, ...args]), builder);
  }
  builder.then = (resolve: (v: unknown) => unknown) => resolve(result);
  const client = { from: (t: string) => (calls.push(['from', t]), builder) } as unknown as SupabaseClient;
  return { client, calls };
}

describe('dépôt des plans : changement d’état conditionné par la version (ADR-0032)', () => {
  it('modifie seulement la version lue et renvoie la nouvelle version', async () => {
    const { client, calls } = stubClient({ data: [{ version: 4 }], error: null });
    expect(await createSupabasePlanRepository(client).setTaskStatus('w1', 't1', 'done', 3)).toBe(4);
    expect(calls).toEqual([
      ['from', 'action_tasks'],
      ['update', { status: 'done' }],
      ['eq', 'id', 't1'],
      ['eq', 'workspace_id', 'w1'],
      ['eq', 'version', 3],
      ['select', 'version'],
    ]);
  });

  it('aucune ligne modifiée : conflit (jamais d’écrasement silencieux)', async () => {
    const { client } = stubClient({ data: [], error: null });
    await expect(createSupabasePlanRepository(client).setTaskStatus('w1', 't1', 'done', 3)).rejects.toEqual(new DataError('conflict'));
  });

  it('plan en attente affiché avec des tâches à faire, version 1', () => {
    const plan = planFromNew({
      id: 'p1',
      workspaceId: 'w1',
      auditId: 'a1',
      title: 'Plan',
      horizonDays: 30,
      tasks: [{ id: 't1', recommendationId: null, title: 'Tâche', description: null, priorityLevel: 'low', dueAt: null }],
    });
    expect(plan.tasks).toEqual([expect.objectContaining({ id: 't1', status: 'todo', completedAt: null, version: 1 })]);
  });
});

describe('tâches ouvertes de l’accueil', () => {
  it('requête bornée et triée par échéance ; espaces archivés écartés ; audit du plan conservé', async () => {
    const { client, calls } = stubClient({
      data: [
        {
          id: 't1',
          title: 'Publier',
          status: 'todo',
          priority_level: 'high',
          due_at: '2026-12-03T12:00:00+00:00',
          workspace_id: 'w1',
          action_plans: { audit_id: 'a1' },
          workspaces: { name: 'Maquis', status: 'active' },
        },
        {
          id: 't2',
          title: 'Ancien',
          status: 'in_progress',
          priority_level: null,
          due_at: null,
          workspace_id: 'w2',
          action_plans: [{ audit_id: 'a2' }],
          workspaces: { name: 'Vieux', status: 'archived' },
        },
        {
          id: 't3',
          title: 'Bio',
          status: 'in_progress',
          priority_level: null,
          due_at: null,
          workspace_id: 'w1',
          action_plans: null,
          workspaces: [{ name: 'Maquis', status: 'active' }],
        },
      ],
      error: null,
    });
    expect(await createSupabasePlanRepository(client).openTasks()).toEqual([
      {
        id: 't1',
        title: 'Publier',
        status: 'todo',
        priorityLevel: 'high',
        dueAt: '2026-12-03T12:00:00+00:00',
        workspaceId: 'w1',
        workspaceName: 'Maquis',
        auditId: 'a1',
      },
      { id: 't3', title: 'Bio', status: 'in_progress', priorityLevel: null, dueAt: null, workspaceId: 'w1', workspaceName: 'Maquis', auditId: null },
    ]);
    expect(calls).toEqual([
      ['from', 'action_tasks'],
      ['select', 'id, title, status, priority_level, due_at, workspace_id, action_plans(audit_id), workspaces(name, status)'],
      ['in', 'status', ['todo', 'in_progress']],
      ['order', 'due_at', { ascending: true, nullsFirst: false }],
      ['limit', OPEN_TASKS_MAX],
    ]);
  });

  it('échéance : en retard seulement à partir du lendemain, aujourd’hui, à venir, sans échéance', () => {
    const now = new Date('2026-12-02T21:30:00Z');
    expect(dueLabel('2026-12-01T12:00:00+00:00', now)).toBe('En retard : échéance du 1 déc. 2026');
    expect(dueLabel('2026-12-02T12:00:00Z', now)).toBe('Échéance aujourd’hui');
    expect(dueLabel('2026-12-09T12:00:00Z', now)).toBe('Échéance le 9 déc. 2026');
    expect(dueLabel(null, now)).toBe('Sans échéance');
  });
});
