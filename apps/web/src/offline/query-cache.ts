import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query } from '@tanstack/react-query';
import type { Persister } from '@tanstack/react-query-persist-client';
import { createStore, del, get, set } from 'idb-keyval';

/**
 * Copie sur l'appareil des données déjà consultées (ADR-0031), pour les relire sans réseau. Seules les lectures
 * réussies de ces familles sont conservées ; les clés contiennent toujours l'identifiant du compte.
 */
export const PERSISTED_QUERIES: ReadonlySet<string> = new Set([
  'profile',
  'sectors',
  'workspaces',
  'workspace',
  'audits',
  'audit',
  // Pages Audits et Conseils (tous les espaces).
  'allAudits',
  'advice',
  // Tâches ouvertes affichées à l'accueil.
  'openTasks',
  'plan',
  // Kit de marque et logo du préparateur (rapport PDF généré hors connexion, ADR-0033).
  'brandKit',
  'myLogo',
  // Notifications déjà reçues et pastille, relues sans réseau (ADR-0037).
  'notifications',
  'notificationsUnread',
  // Versions publiées des applications (invitation à recharger, ADR-0038).
  'publishedVersions',
]);

/** Durée de conservation : au-delà, la copie est ignorée et supprimée au chargement suivant. */
export const QUERY_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const shouldPersistQuery = (query: Pick<Query, 'queryKey' | 'state'>): boolean =>
  query.state.status === 'success' && typeof query.queryKey[0] === 'string' && PERSISTED_QUERIES.has(query.queryKey[0]);

export type TextStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** Stockage en mémoire (tests, navigateur sans IndexedDB). */
export function memoryTextStorage(): TextStorage & { readonly entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: async (key) => entries.get(key) ?? null,
    setItem: async (key, value) => void entries.set(key, value),
    removeItem: async (key) => void entries.delete(key),
  };
}

/**
 * IndexedDB (base « strateo-cache », distincte de la file d'attente). Une erreur du navigateur (navigation privée,
 * quota) n'empêche jamais l'application de fonctionner : la copie est simplement absente.
 */
export function indexedDbTextStorage(): TextStorage {
  if (typeof indexedDB === 'undefined') return memoryTextStorage();
  const store = createStore('strateo-cache', 'requetes');
  return {
    getItem: (key) => get<string>(key, store).then((v) => v ?? null, () => null),
    setItem: (key, value) => set(key, value, store).catch(() => undefined),
    removeItem: (key) => del(key, store).catch(() => undefined),
  };
}

/** Écriture regroupée au plus une fois par seconde (réglable pour les tests). */
export function createQueryPersister(storage: TextStorage = indexedDbTextStorage(), throttleTime = 1000): Persister {
  return createAsyncStoragePersister({ storage, key: 'strateo.requetes', throttleTime });
}
