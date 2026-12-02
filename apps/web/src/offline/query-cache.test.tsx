import 'fake-indexeddb/auto';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AppServices } from '../app/services';
import { DataError } from '../data/profiles';
import { fakeServices, onboard } from '../test/fakes';
import { renderApp } from '../test/render-app';
import { createQueryPersister, indexedDbTextStorage, memoryTextStorage, shouldPersistQuery } from './query-cache';

const query = (key: unknown[], status: 'success' | 'error' | 'pending') =>
  ({ queryKey: key, state: { status } }) as unknown as Parameters<typeof shouldPersistQuery>[0];

describe('copie des données sur l’appareil : règles', () => {
  it('seules les lectures réussies des familles prévues sont conservées', () => {
    expect(shouldPersistQuery(query(['workspaces', 'u1'], 'success'))).toBe(true);
    expect(shouldPersistQuery(query(['audit', 'u1', 'a1'], 'success'))).toBe(true);
    expect(shouldPersistQuery(query(['audit', 'u1', 'a1'], 'error'))).toBe(false);
    expect(shouldPersistQuery(query(['audit', 'u1', 'a1'], 'pending'))).toBe(false);
    expect(shouldPersistQuery(query(['export', 'u1'], 'success'))).toBe(false);
    expect(shouldPersistQuery(query([], 'success'))).toBe(false);
  });

  it('IndexedDB : lecture, écriture et suppression', async () => {
    const storage = indexedDbTextStorage();
    expect(await storage.getItem('clé')).toBeNull();
    await storage.setItem('clé', 'valeur');
    expect(await storage.getItem('clé')).toBe('valeur');
    await storage.removeItem('clé');
    expect(await storage.getItem('clé')).toBeNull();
  });
});

/** Tous les dépôts injoignables (réseau absent) ; la session reste celle de l'appareil. */
function unreachable(services: AppServices, calls: string[]): AppServices {
  const down = <T extends object>(name: string, repo: T): T =>
    new Proxy(repo, {
      get: (target, prop) => {
        const value = Reflect.get(target, prop) as unknown;
        if (typeof value !== 'function') return value;
        return () => {
          calls.push(`${name}.${String(prop)}`);
          return Promise.reject(new DataError('network'));
        };
      },
    });
  return {
    ...services,
    profiles: down('profiles', services.profiles),
    workspaces: down('workspaces', services.workspaces),
    workspaceDetail: down('workspaceDetail', services.workspaceDetail),
    audits: down('audits', services.audits),
    plans: down('plans', services.plans),
  };
}

function setup() {
  const ctx = fakeServices();
  const user = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, user, 'business', { name: 'Maison Lysa' });
  ctx.auth.signInAs(user);
  const storage = memoryTextStorage();
  return { ...ctx, storage, persister: createQueryPersister(storage, 0) };
}

/** Vieillit la copie enregistrée : au chargement suivant, les données sont à actualiser (nouvelle lecture). */
function age(storage: ReturnType<typeof memoryTextStorage>, ms: number) {
  const raw = storage.entries.get('strateo.requetes');
  if (!raw) throw new Error('aucune copie');
  const client = JSON.parse(raw) as { timestamp: number; clientState: { queries: { state: { dataUpdatedAt: number } }[] } };
  client.timestamp -= ms;
  for (const q of client.clientState.queries) q.state.dataUpdatedAt -= ms;
  storage.entries.set('strateo.requetes', JSON.stringify(client));
}

describe('copie des données sur l’appareil : parcours', () => {
  it('données consultées relues sans réseau après rechargement, sans message d’erreur ; supprimées à la déconnexion', async () => {
    const { services, storage, persister, workspaces } = setup();
    const ws = workspaces.rows[0];
    if (!ws) throw new Error('espace absent');
    renderApp('/', services, { queryPersister: persister });
    expect(await screen.findByRole('link', { name: /Maison Lysa/ })).toBeInTheDocument();
    await waitFor(() => expect(storage.entries.get('strateo.requetes')).toContain('Maison Lysa'));
    cleanup();

    // Rechargement deux minutes plus tard, sans réseau : la nouvelle lecture échoue, la copie reste affichée.
    age(storage, 120_000);
    const calls: string[] = [];
    renderApp('/', unreachable(services, calls), { queryPersister: persister });
    expect(await screen.findByRole('heading', { level: 1, name: 'Bonjour Awa' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Maison Lysa/ })).toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c === 'workspaces.listMine').length).toBeGreaterThanOrEqual(2), { timeout: 5000 });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText('Espaces indisponibles')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Maison Lysa/ })).toBeInTheDocument();
    cleanup();

    // Déconnexion : la copie disparaît de l'appareil.
    renderApp('/profil', services, { queryPersister: persister });
    fireEvent.click(await screen.findByRole('button', { name: 'Se déconnecter' }));
    await screen.findByRole('heading', { level: 1, name: 'Connexion' });
    await waitFor(() => expect(storage.entries.get('strateo.requetes') ?? '').not.toContain('Maison Lysa'));
  });

  it('copie écrite par une version dont la forme des données diffère : ignorée', async () => {
    const { services, storage, persister } = setup();
    renderApp('/', services, { queryPersister: persister, dataSchema: 'v1' });
    expect(await screen.findByRole('link', { name: /Maison Lysa/ })).toBeInTheDocument();
    await waitFor(() => expect(storage.entries.get('strateo.requetes')).toContain('Maison Lysa'));
    cleanup();

    renderApp('/', unreachable(services, []), { queryPersister: persister, dataSchema: 'v2' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Compte indisponible' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText(/Maison Lysa/)).not.toBeInTheDocument();
  });

  it('copie plus ancienne que la durée de conservation : ignorée', async () => {
    const { services, storage, persister } = setup();
    renderApp('/', services, { queryPersister: persister });
    expect(await screen.findByRole('link', { name: /Maison Lysa/ })).toBeInTheDocument();
    await waitFor(() => expect(storage.entries.get('strateo.requetes')).toContain('Maison Lysa'));
    cleanup();

    age(storage, 8 * 24 * 60 * 60 * 1000);
    renderApp('/', unreachable(services, []), { queryPersister: persister });
    expect(await screen.findByRole('heading', { level: 1, name: 'Compte indisponible' }, { timeout: 5000 })).toBeInTheDocument();
  });
});
