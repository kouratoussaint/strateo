import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServices } from '../app/services';
import { useCurrentUser } from '../auth/AuthProvider';
import type { Logo } from '../brand/logo';
import { EMPTY_BRAND_KIT, type BrandKit, type BrandKitPatch } from './brand';

export const brandKitKey = (userId: string, workspaceId: string) => ['brandKit', userId, workspaceId] as const;
export const myLogoKey = (userId: string) => ['myLogo', userId] as const;

export function useBrandKit(workspaceId: string) {
  const user = useCurrentUser();
  const { brand } = useServices();
  return useQuery({ queryKey: brandKitKey(user.id, workspaceId), queryFn: () => brand.kit(workspaceId), enabled: workspaceId !== '' });
}

export function useSaveBrandKit(workspaceId: string) {
  const user = useCurrentUser();
  const { brand } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: BrandKitPatch) => brand.saveKit(workspaceId, patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: brandKitKey(user.id, workspaceId) }),
  });
}

export function useSetKitLogo(workspaceId: string) {
  const user = useCurrentUser();
  const { brand } = useServices();
  const queryClient = useQueryClient();
  const key = brandKitKey(user.id, workspaceId);
  return useMutation({
    mutationFn: (logo: Logo | null) => brand.setKitLogo(workspaceId, logo),
    onSuccess: (_v, logo) => {
      const current = queryClient.getQueryData<BrandKit | null>(key);
      queryClient.setQueryData<BrandKit>(key, { ...EMPTY_BRAND_KIT, ...(current ?? {}), logo });
      return queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

export function useMyLogo() {
  const user = useCurrentUser();
  const { brand } = useServices();
  return useQuery({ queryKey: myLogoKey(user.id), queryFn: () => brand.myLogo(user.id) });
}

export function useSetMyLogo() {
  const user = useCurrentUser();
  const { brand } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (logo: Logo | null) => brand.setMyLogo(user.id, logo),
    onSuccess: (_v, logo) => {
      queryClient.setQueryData(myLogoKey(user.id), logo);
      return queryClient.invalidateQueries({ queryKey: myLogoKey(user.id) });
    },
  });
}
