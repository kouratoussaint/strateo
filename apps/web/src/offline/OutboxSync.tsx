import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useServices } from '../app/services';
import { useAuth } from '../auth/AuthProvider';
import { useSound } from '../settings/PreferencesContext';
import { flushOutbox } from './sync';

/** Nouvelle tentative périodique tant que des opérations attendent (en plus du retour du réseau). */
const RETRY_MS = 60_000;

/**
 * Synchronisation de la file d'attente du compte connecté : au démarrage, au retour du réseau, à chaque ajout
 * et périodiquement. Une seule synchronisation à la fois.
 */
export function OutboxSync() {
  const services = useServices();
  const { state } = useAuth();
  const queryClient = useQueryClient();
  const sound = useSound();
  const running = useRef(false);
  const userId = state.status === 'signedIn' ? state.user.id : null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const sync = async () => {
      if (running.current || cancelled || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      running.current = true;
      try {
        const result = await flushOutbox(services, userId);
        if (result.sent > 0 || result.failed > 0) {
          await Promise.all(
            (['audits', 'audit', 'plan', 'allAudits', 'advice', 'openTasks'] as const).map((family) => queryClient.invalidateQueries({ queryKey: [family, userId] })),
          );
          if (result.sent > 0) sound('success');
        }
      } finally {
        running.current = false;
      }
    };
    void sync();
    const onOnline = () => void sync();
    window.addEventListener('online', onOnline);
    const timer = setInterval(() => void sync(), RETRY_MS);
    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
      clearInterval(timer);
    };
  }, [services, userId, queryClient, sound]);
  return null;
}
