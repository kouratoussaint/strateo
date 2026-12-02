import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '../auth/AuthProvider';
import { useServices } from '../app/services';
import type { SaveAuditPayload } from '../audit/payload';

export const auditsKey = (userId: string, workspaceId: string) => ['audits', userId, workspaceId] as const;
export const auditKey = (userId: string, auditId: string) => ['audit', userId, auditId] as const;
export const allAuditsKey = (userId: string) => ['allAudits', userId] as const;
export const adviceKey = (userId: string, auditIds: readonly string[]) => ['advice', userId, ...auditIds] as const;

/** Pages Audits et Conseils à recharger après un enregistrement, une suppression ou un plan d'action. */
export const invalidateAuditLists = (queryClient: QueryClient, userId: string) =>
  Promise.all(
    // La suppression d'un audit emporte ses plans : les tâches de l'accueil aussi sont relues.
    (['allAudits', 'advice', 'openTasks'] as const).map((family) => queryClient.invalidateQueries({ queryKey: [family, userId] })),
  );

/** Audits de tous les espaces (page Audits, et base de la page Conseils). */
export function useAllAudits() {
  const user = useCurrentUser();
  const { audits } = useServices();
  return useQuery({ queryKey: allAuditsKey(user.id), queryFn: () => audits.listAll() });
}

/** Recommandations des audits indiqués (page Conseils) ; rien n'est demandé tant que la liste n'est pas connue. */
export function useAdvice(auditIds: readonly string[], enabled: boolean) {
  const user = useCurrentUser();
  const { audits } = useServices();
  return useQuery({ queryKey: adviceKey(user.id, auditIds), queryFn: () => audits.listRecommendations(auditIds), enabled });
}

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
    onSuccess: () =>
      Promise.all([queryClient.invalidateQueries({ queryKey: auditsKey(user.id, workspaceId) }), invalidateAuditLists(queryClient, user.id)]),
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
      await Promise.all([queryClient.invalidateQueries({ queryKey: auditsKey(user.id, workspaceId) }), invalidateAuditLists(queryClient, user.id)]);
    },
  });
}
