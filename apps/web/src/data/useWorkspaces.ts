import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '../auth/AuthProvider';
import { useServices } from '../app/services';
import type { AccountMode } from './profiles';
import { profileKey } from './useProfile';
import type { SetupWorkspaceInput } from './workspaces';

export const workspacesKey = (userId: string) => ['workspaces', userId] as const;
export const SECTORS_KEY = ['sectors'] as const;

export function useWorkspaces() {
  const user = useCurrentUser();
  const { workspaces } = useServices();
  return useQuery({ queryKey: workspacesKey(user.id), queryFn: () => workspaces.listMine() });
}

/** Référentiel des secteurs (lecture seule, stable : conservé pendant la session). */
export function useSectors() {
  const { workspaces } = useServices();
  return useQuery({ queryKey: SECTORS_KEY, queryFn: () => workspaces.sectors(), staleTime: Infinity });
}

/**
 * Fin de l'accueil : création de l'espace (idempotente) puis enregistrement du mode. En cas d'échec,
 * une nouvelle tentative réutilise le même identifiant et ne crée pas de doublon.
 */
export function useCompleteOnboarding() {
  const user = useCurrentUser();
  const { workspaces, profiles } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ mode, workspace }: { mode: AccountMode; workspace: SetupWorkspaceInput }) => {
      await workspaces.setup(workspace);
      return profiles.setAccountMode(user.id, mode);
    },
    onSuccess: async (profile) => {
      queryClient.setQueryData(profileKey(user.id), profile);
      await queryClient.invalidateQueries({ queryKey: workspacesKey(user.id) });
    },
  });
}
