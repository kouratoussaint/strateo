import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '../auth/AuthProvider';
import { useServices } from '../app/services';
import type { OutboxEntry } from '../offline/outbox';
import { isNetworkError } from '../offline/sync';
import { outboxKey } from '../offline/useOutbox';
import { auditKey } from './useAudits';
import type { ActionPlan, ActionTask, NewPlan, TaskStatus } from './plans';

export const planForAuditKey = (userId: string, auditId: string) => ['plan', userId, auditId] as const;
export const openTasksKey = (userId: string) => ['openTasks', userId] as const;

/** Tâches ouvertes des espaces actifs, échéance la plus proche d'abord (accueil). */
export function useOpenTasks() {
  const user = useCurrentUser();
  const { plans } = useServices();
  return useQuery({ queryKey: openTasksKey(user.id), queryFn: () => plans.openTasks() });
}

export const TASK_STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  todo: 'À faire',
  in_progress: 'En cours',
  done: 'Terminée',
  cancelled: 'Abandonnée',
};

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

export function usePlanForAudit(auditId: string) {
  const user = useCurrentUser();
  const { plans } = useServices();
  return useQuery({ queryKey: planForAuditKey(user.id, auditId), queryFn: () => plans.forAudit(auditId) });
}

/**
 * Création d'un plan : en ligne, appel direct (idempotent) ; hors connexion ou réseau perdu pendant l'envoi, le plan
 * est conservé sur l'appareil et envoyé automatiquement au retour du réseau (ADR-0032).
 */
export function useCreatePlan(auditId: string) {
  const user = useCurrentUser();
  const { plans, outbox } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (plan: NewPlan): Promise<{ queued: boolean }> => {
      const queue = async () => {
        const n = plan.tasks.length;
        await outbox.put({
          id: plan.id,
          userId: user.id,
          workspaceId: plan.workspaceId,
          kind: 'plan.create',
          payload: plan,
          label: `Plan d’action · ${n} tâche${n > 1 ? 's' : ''}`,
          createdAt: new Date().toISOString(),
          attempts: 0,
          status: 'pending',
          error: null,
        });
        return { queued: true };
      };
      if (offline()) return queue();
      try {
        await plans.create(plan);
        return { queued: false };
      } catch (e) {
        if (isNetworkError(e)) return queue();
        throw e;
      }
    },
    onSuccess: async ({ queued }) => {
      if (queued) {
        await queryClient.invalidateQueries({ queryKey: outboxKey(user.id) });
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: planForAuditKey(user.id, auditId) }),
        queryClient.invalidateQueries({ queryKey: auditKey(user.id, auditId) }),
        // Les recommandations retenues passent à « acceptée » (page Conseils) ; nouvelles tâches à l'accueil.
        queryClient.invalidateQueries({ queryKey: ['advice', user.id] }),
        queryClient.invalidateQueries({ queryKey: openTasksKey(user.id) }),
      ]);
    },
  });
}

export type TaskStatusInput = {
  readonly plan: ActionPlan;
  /** La tâche telle que lue sur le serveur (ou telle que créée par un plan en attente) : état et version de départ. */
  readonly task: ActionTask;
  readonly status: TaskStatus;
  /** Plan pas encore envoyé : le changement suit sa création dans la file d'attente. */
  readonly planPending: boolean;
};

/**
 * Changement d'état d'une tâche, conditionné par sa version (ADR-0032). En ligne : appliqué si personne ne l'a modifiée
 * entre-temps, sinon conflit signalé. Hors connexion (ou plan en attente, ou changement déjà en attente pour cette
 * tâche) : mis en attente, un seul changement par tâche ; revenir à l'état du serveur annule l'attente.
 */
export function useSetTaskStatus(auditId: string, workspaceId: string) {
  const user = useCurrentUser();
  const { plans, outbox } = useServices();
  const queryClient = useQueryClient();
  const key = planForAuditKey(user.id, auditId);
  return useMutation({
    mutationFn: async ({ plan, task, status, planPending }: TaskStatusInput): Promise<{ queued: boolean; version?: number }> => {
      const existing = (await outbox.list(user.id)).find(
        (e): e is Extract<OutboxEntry, { kind: 'task.status' }> => e.kind === 'task.status' && e.id === task.id,
      );
      const queue = async () => {
        if (existing) {
          if (existing.status === 'pending' && status === task.status && existing.payload.expectedVersion === task.version) {
            await outbox.remove(existing.id);
          } else {
            await outbox.put({ ...existing, payload: { ...existing.payload, status }, label: label(task, status), status: 'pending', error: null });
          }
        } else {
          await outbox.put({
            id: task.id,
            userId: user.id,
            workspaceId,
            kind: 'task.status',
            payload: { planId: plan.id, auditId: plan.auditId, taskId: task.id, status, expectedVersion: task.version },
            label: label(task, status),
            createdAt: new Date().toISOString(),
            attempts: 0,
            status: 'pending',
            error: null,
          });
        }
        return { queued: true };
      };
      if (planPending || existing || offline()) return queue();
      try {
        return { queued: false, version: await plans.setTaskStatus(workspaceId, task.id, status, task.version) };
      } catch (e) {
        if (isNetworkError(e)) return queue();
        throw e;
      }
    },
    onSuccess: async ({ queued, version }, { task, status }) => {
      if (queued) {
        await queryClient.invalidateQueries({ queryKey: outboxKey(user.id) });
        return;
      }
      const current = queryClient.getQueryData<ActionPlan | null>(key);
      if (current && version !== undefined) {
        queryClient.setQueryData<ActionPlan>(key, {
          ...current,
          tasks: current.tasks.map((t) => (t.id === task.id ? { ...t, status, version } : t)),
        });
      }
      await Promise.all([queryClient.invalidateQueries({ queryKey: key }), queryClient.invalidateQueries({ queryKey: openTasksKey(user.id) })]);
    },
    // Conflit ou refus : la version à jour est relue.
    onError: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

const label = (task: ActionTask, status: TaskStatus) => `Tâche « ${task.title.slice(0, 60)} » : ${TASK_STATUS_LABELS[status]}`;
