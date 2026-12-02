import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServices } from '../app/services';
import { useCurrentUser } from '../auth/AuthProvider';
import type { AppVersions } from './admin';

export const isAdminKey = (userId: string) => ['isAdmin', userId] as const;
export const adminOverviewKey = (userId: string) => ['adminOverview', userId] as const;

export function useIsAdmin() {
  const user = useCurrentUser();
  const { admin } = useServices();
  return useQuery({ queryKey: isAdminKey(user.id), queryFn: () => admin.isAdmin(), staleTime: 10 * 60 * 1000 });
}

export function useAdminOverview(enabled: boolean) {
  const user = useCurrentUser();
  const { admin } = useServices();
  return useQuery({ queryKey: adminOverviewKey(user.id), queryFn: () => admin.overview(), enabled });
}

function useAdminMutation<T>(fn: (input: T) => Promise<void>) {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => queryClient.invalidateQueries({ queryKey: adminOverviewKey(user.id) }) });
}

export function useSetFeatureFlag() {
  const { admin } = useServices();
  return useAdminMutation(({ key, enabled }: { key: string; enabled: boolean }) => admin.setFeatureFlag(key, enabled));
}

export function useSetAiModel() {
  const { admin } = useServices();
  return useAdminMutation(({ id, enabled, dailyLimit }: { id: string; enabled: boolean; dailyLimit: number }) =>
    admin.setAiModel(id, enabled, dailyLimit),
  );
}

export function useSetVersions() {
  const { admin } = useServices();
  return useAdminMutation((versions: AppVersions) => admin.setVersions(versions));
}
