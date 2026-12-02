import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useServices } from '../app/services';
import { useCurrentUser } from '../auth/AuthProvider';
import type { SaveAuditPayload } from '../audit/payload';
import { auditsKey, invalidateAuditLists } from '../data/useAudits';
import type { OutboxEntry } from './outbox';
import { isNetworkError } from './sync';

export const outboxKey = (userId: string) => ['outbox', userId] as const;

/** État du réseau vu par le navigateur, mis à jour en direct. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** Opérations en attente du compte (mises à jour à chaque changement de la file). */
export function useOutbox() {
  const user = useCurrentUser();
  const { outbox } = useServices();
  const queryClient = useQueryClient();
  useEffect(() => outbox.subscribe(() => void queryClient.invalidateQueries({ queryKey: outboxKey(user.id) })), [outbox, queryClient, user.id]);
  return useQuery({ queryKey: outboxKey(user.id), queryFn: () => outbox.list(user.id), staleTime: 0 });
}

export type SaveOutcome = { readonly id: string; readonly queued: boolean };

/**
 * Enregistrement d'un audit : en ligne, appel direct (idempotent) ; hors connexion ou réseau perdu pendant l'envoi,
 * l'audit est conservé sur l'appareil et envoyé automatiquement au retour du réseau (ADR-0029).
 */
export function useSaveAuditOrQueue(workspaceId: string) {
  const user = useCurrentUser();
  const { audits, outbox } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ payload, label }: { payload: SaveAuditPayload; label: string }): Promise<SaveOutcome> => {
      const id = payload.id as string;
      const queue = async () => {
        const entry: OutboxEntry = {
          id,
          userId: user.id,
          workspaceId,
          kind: 'audit.save',
          payload,
          label,
          createdAt: new Date().toISOString(),
          attempts: 0,
          status: 'pending',
          error: null,
        };
        await outbox.put(entry);
        return { id, queued: true };
      };
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return queue();
      try {
        return { id: await audits.save(payload), queued: false };
      } catch (e) {
        if (isNetworkError(e)) return queue();
        throw e;
      }
    },
    onSuccess: async (outcome) => {
      if (outcome.queued) await queryClient.invalidateQueries({ queryKey: outboxKey(user.id) });
      else await Promise.all([queryClient.invalidateQueries({ queryKey: auditsKey(user.id, workspaceId) }), invalidateAuditLists(queryClient, user.id)]);
    },
  });
}
