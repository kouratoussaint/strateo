import { useQuery } from '@tanstack/react-query';
import { useServices } from '../app/services';

export const publishedVersionsKey = ['publishedVersions'] as const;

/** Versions publiées par l'administration (réglage public, relu sans réseau). */
export function usePublishedVersions() {
  const { settings } = useServices();
  return useQuery({ queryKey: publishedVersionsKey, queryFn: () => settings.publishedVersions(), staleTime: 60 * 60 * 1000 });
}
