import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '../auth/AuthProvider';
import { useServices } from '../app/services';
import type { SaveAuditPayload } from '../audit/payload';

export const auditsKey = (userId: string, workspaceId: string) => ['audits', userId, workspaceId] as const;
export const auditKey = (userId: string, auditId: string) => ['audit', userId, auditId] as const;

export function useWorkspaceAudits(workspaceId: string) {
  const user = useCurrentUser();
  const { audits } = useServices();
  return useQuery({ queryKey: auditsKey(user.id, workspaceId), queryFn: () => audits.listForWorkspace(workspaceId) });
}

export function useAudit(auditId: string) {
  const user = useCurrentUser();
  const { audits } = useServices();
  return useQuery({ queryKey: auditKey(user.id, auditId), queryFn: () => audits.get(auditId) });
}

/** Enregistrement idempotent : une nouvelle tentative avec la même charge utile ne crée pas de doublon. */
export function useSaveAudit(workspaceId: string) {
  const user = useCurrentUser();
  const { audits } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: SaveAuditPayload) => audits.save(payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: auditsKey(user.id, workspaceId) }),
  });
}

/** Suppression d'un audit : la liste de l'espace est rechargée, le détail retiré du cache. */
export function useDeleteAudit(workspaceId: string) {
  const user = useCurrentUser();
  const { audits } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (auditId: string) => audits.remove(auditId),
    onSuccess: async (_deleted, auditId) => {
      queryClient.removeQueries({ queryKey: auditKey(user.id, auditId) });
      await queryClient.invalidateQueries({ queryKey: auditsKey(user.id, workspaceId) });
    },
  });
}
