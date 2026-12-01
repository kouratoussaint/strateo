import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '../auth/AuthProvider';
import { useServices } from '../app/services';
import type { Profile } from './profiles';

export const profileKey = (userId: string) => ['profile', userId] as const;

export function useProfile() {
  const user = useCurrentUser();
  const { profiles } = useServices();
  return useQuery({ queryKey: profileKey(user.id), queryFn: () => profiles.get(user.id) });
}

export function useUpdateDisplayName() {
  const user = useCurrentUser();
  const { profiles } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (displayName: string) => profiles.updateDisplayName(user.id, displayName),
    onSuccess: (profile: Profile) => queryClient.setQueryData(profileKey(user.id), profile),
  });
}
