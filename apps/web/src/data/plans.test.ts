import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { createSupabasePlanRepository, planFromNew } from './plans';
import { DataError } from './profiles';

/** Client PostgREST minimal : enregistre chaque appel et renvoie le résultat prévu. */
function stubClient(result: { data: unknown; error: unknown }) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'update', 'order', 'limit']) {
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
