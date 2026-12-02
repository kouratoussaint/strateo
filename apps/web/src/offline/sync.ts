import type { AppServices } from '../app/services';
import { DataError } from '../data/profiles';
import type { OutboxEntry } from './outbox';

/** Exécute une opération en attente avec le service concerné (mêmes appels idempotents qu'en ligne). */
async function run(services: AppServices, entry: OutboxEntry): Promise<void> {
  switch (entry.kind) {
    case 'audit.save':
      await services.audits.save(entry.payload);
      return;
    case 'plan.create':
      await services.plans.create(entry.payload);
      return;
    case 'task.status': {
      const { taskId, status, expectedVersion } = entry.payload;
      await services.plans.setTaskStatus(entry.workspaceId, taskId, status, expectedVersion);
      return;
    }
  }
}

export type SyncResult = { readonly sent: number; readonly failed: number; readonly offline: boolean };

/**
 * Envoie les opérations en attente du compte, dans l'ordre. Réseau absent : arrêt, tout reste en attente.
 * Refus du serveur (droits, données) : l'opération passe en échec et attend une décision de l'utilisateur.
 */
export async function flushOutbox(services: AppServices, userId: string): Promise<SyncResult> {
  let sent = 0;
  let failed = 0;
  const audits: string[] = [];
  const done = async (offline: boolean): Promise<SyncResult> => {
    // Avis « audit enregistré après reconnexion » (ADR-0037) : au mieux, sans bloquer la synchronisation.
    if (audits.length > 0) await services.notifications.recordSyncedAudits(audits).catch(() => undefined);
    return { sent, failed, offline };
  };
  for (const entry of await services.outbox.list(userId)) {
    if (entry.status !== 'pending') continue;
    try {
      await run(services, entry);
      await services.outbox.remove(entry.id);
      sent += 1;
      if (entry.kind === 'audit.save' && typeof entry.payload.id === 'string') audits.push(entry.payload.id);
    } catch (e) {
      if (e instanceof DataError && e.kind === 'network') return done(true);
      if (!(e instanceof DataError) || e.kind === 'unknown') {
        // Erreur passagère possible (serveur indisponible) : l'opération reste en attente, nouvelle tentative plus tard.
        await services.outbox.put({ ...entry, attempts: entry.attempts + 1 });
        return done(true);
      }
      await services.outbox.put({ ...entry, attempts: entry.attempts + 1, status: 'failed', error: e.kind });
      failed += 1;
    }
  }
  return done(false);
}

/** Échec dû au réseau (absence de connexion, serveur injoignable) : l'opération peut être mise en attente. */
export const isNetworkError = (e: unknown): boolean => e instanceof DataError && e.kind === 'network';
