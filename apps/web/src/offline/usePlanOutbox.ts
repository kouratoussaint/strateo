import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useServices } from '../app/services';
import { useCurrentUser } from '../auth/AuthProvider';
import type { OutboxEntry } from './outbox';
import { flushOutbox } from './sync';
import { outboxKey } from './useOutbox';

type PlanEntry = Extract<OutboxEntry, { kind: 'plan.create' }>;
type TaskEntry = Extract<OutboxEntry, { kind: 'task.status' }>;

/**
 * Décisions de l'utilisateur sur les opérations de plan refusées par le serveur (ADR-0032) : réessayer, abandonner,
 * et pour un conflit, appliquer son choix sur la version actuelle ou garder l'état actuel.
 */
export function usePlanOutboxActions(auditId: string) {
  const services = useServices();
  const user = useCurrentUser();
  const queryClient = useQueryClient();

  const refresh = useCallback(async () => {
    await Promise.all(
      [outboxKey(user.id), ['plan', user.id, auditId], ['audit', user.id, auditId], ['advice', user.id], ['openTasks', user.id]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  }, [auditId, queryClient, user.id]);

  const send = useCallback(
    async (entry: OutboxEntry) => {
      await services.outbox.put({ ...entry, status: 'pending', error: null });
      await flushOutbox(services, user.id);
      await refresh();
    },
    [refresh, services, user.id],
  );

  return useMemo(
    () => ({
      /** Nouvel envoi à l'identique (même identifiant : aucun doublon). */
      retry: send,
      /** Plan abandonné, avec les changements d'état de ses tâches. */
      abandonPlan: async (entry: PlanEntry) => {
        for (const e of await services.outbox.list(user.id)) {
          if (e.id === entry.id || (e.kind === 'task.status' && e.payload.planId === entry.payload.id)) await services.outbox.remove(e.id);
        }
        await refresh();
      },
      /** Conflit : l'utilisateur maintient son choix, appliqué sur la version actuelle de la tâche. */
      applyMine: async (entry: TaskEntry) => {
        const current = (await services.plans.forAudit(auditId))?.tasks.find((t) => t.id === entry.payload.taskId);
        if (!current) {
          // Tâche supprimée entre-temps : plus rien à appliquer.
          await services.outbox.remove(entry.id);
          await refresh();
          return;
        }
        await send({ ...entry, payload: { ...entry.payload, expectedVersion: current.version } });
      },
      /** Changement abandonné : l'état du serveur reste. */
      discard: async (entry: OutboxEntry) => {
        await services.outbox.remove(entry.id);
        await refresh();
      },
    }),
    [auditId, refresh, send, services, user.id],
  );
}
