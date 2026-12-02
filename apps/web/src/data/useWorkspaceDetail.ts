import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '../auth/AuthProvider';
import { useServices } from '../app/services';
import type { SetupWorkspaceInput } from './workspaces';
import { workspacesKey } from './useWorkspaces';
import type { WorkspaceDetailRepository } from './workspace-detail';

export const workspaceDetailKey = (userId: string, workspaceId: string) => ['workspace', userId, workspaceId] as const;

export function useWorkspaceDetail(workspaceId: string) {
  const user = useCurrentUser();
  const { workspaceDetail } = useServices();
  return useQuery({
    queryKey: workspaceDetailKey(user.id, workspaceId),
    queryFn: () => workspaceDetail.get(workspaceId, user.id),
  });
}

/** Modification d'un espace : la fiche et la liste des espaces sont rechargées ensuite. */
export function useWorkspaceMutation<A>(workspaceId: string, run: (repo: WorkspaceDetailRepository, args: A) => Promise<void>) {
  const user = useCurrentUser();
  const { workspaceDetail } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: A) => run(workspaceDetail, args),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceDetailKey(user.id, workspaceId) }),
        queryClient.invalidateQueries({ queryKey: workspacesKey(user.id) }),
      ]);
    },
  });
}

/** Ajout d'un client ou prospect au portefeuille (création idempotente). */
export function useAddWorkspace() {
  const user = useCurrentUser();
  const { workspaces } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SetupWorkspaceInput) => workspaces.setup(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workspacesKey(user.id) }),
  });
}
