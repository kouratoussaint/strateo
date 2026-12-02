import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '../auth/AuthProvider';
import { useServices } from '../app/services';
import { auditKey } from './useAudits';
import type { ActionPlan, NewPlan, TaskStatus } from './plans';

export const planForAuditKey = (userId: string, auditId: string) => ['plan', userId, auditId] as const;

export function usePlanForAudit(auditId: string) {
  const user = useCurrentUser();
  const { plans } = useServices();
  return useQuery({ queryKey: planForAuditKey(user.id, auditId), queryFn: () => plans.forAudit(auditId) });
}

export function useCreatePlan(auditId: string) {
  const user = useCurrentUser();
  const { plans } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (plan: NewPlan) => plans.create(plan),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: planForAuditKey(user.id, auditId) }),
        queryClient.invalidateQueries({ queryKey: auditKey(user.id, auditId) }),
      ]);
    },
  });
}

/** Changement d'état d'une tâche, affiché immédiatement puis confirmé (annulé si le serveur refuse). */
export function useSetTaskStatus(auditId: string, workspaceId: string) {
  const user = useCurrentUser();
  const { plans } = useServices();
  const queryClient = useQueryClient();
  const key = planForAuditKey(user.id, auditId);
  return useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: TaskStatus }) => plans.setTaskStatus(workspaceId, taskId, status),
    onMutate: async ({ taskId, status }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ActionPlan | null>(key);
      if (previous) {
        queryClient.setQueryData<ActionPlan>(key, { ...previous, tasks: previous.tasks.map((t) => (t.id === taskId ? { ...t, status } : t)) });
      }
      return { previous };
    },
    onError: (_e, _v, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}
