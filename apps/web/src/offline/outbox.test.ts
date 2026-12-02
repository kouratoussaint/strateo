import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import type { AppServices } from '../app/services';
import { DataError } from '../data/profiles';
import { DexieOutboxStore, MemoryOutboxStore, type OutboxEntry, type OutboxStore } from './outbox';
import { flushOutbox } from './sync';

const entry = (id: string, userId = 'u1', createdAt = `2026-12-02T10:00:0${id.slice(-1)}Z`): OutboxEntry => ({
  id,
  userId,
  workspaceId: 'w1',
  kind: 'audit.save',
  payload: { id } as unknown as OutboxEntry['payload'],
  label: `Audit ${id}`,
  createdAt,
  attempts: 0,
  status: 'pending',
  error: null,
});

for (const [name, make] of [
  ['mémoire', () => new MemoryOutboxStore()],
  ['IndexedDB (Dexie)', () => new DexieOutboxStore()],
] as const) {
  describe(`file d’attente — ${name}`, () => {
    it('par compte, dans l’ordre, sans doublon ; notifications de changement', async () => {
      const store: OutboxStore = make();
      const listener = vi.fn();
      const off = store.subscribe(listener);
      for (const e of [entry('a2'), entry('a1'), entry('b1', 'u2'), { ...entry('a1'), label: 'modifié' }]) await store.put(e);
      const mine = await store.list('u1');
      expect(mine.map((e) => e.id)).toEqual(['a1', 'a2']);
      expect(mine[0]?.label).toBe('modifié');
      expect((await store.list('u2')).map((e) => e.id)).toEqual(['b1']);
      await store.remove('a1');
      expect((await store.list('u1')).map((e) => e.id)).toEqual(['a2']);
      expect(listener).toHaveBeenCalledTimes(5);
      off();
      await store.remove('a2');
      expect(listener).toHaveBeenCalledTimes(5);
      await store.remove('b1');
    });
  });
}

describe('envoi des opérations en attente', () => {
  const services = (save: (p: unknown) => Promise<string>, record: (ids: readonly string[]) => Promise<void> = async () => undefined) => {
    const outbox = new MemoryOutboxStore();
    const synced: string[][] = [];
    const recordSyncedAudits = async (ids: readonly string[]) => {
      synced.push([...ids]);
      await record(ids);
    };
    return { outbox, synced, services: { outbox, audits: { save }, notifications: { recordSyncedAudits } } as unknown as AppServices };
  };

  it('envoyées dans l’ordre puis retirées ; réseau absent : arrêt, rien n’est perdu', async () => {
    const calls: string[] = [];
    let offline = false;
    const { outbox, synced, services: s } = services(async (p) => {
      const id = (p as { id: string }).id;
      if (offline) throw new DataError('network');
      calls.push(id);
      return id;
    });
    await outbox.put(entry('a2'));
    await outbox.put(entry('a1'));
    offline = true;
    expect(await flushOutbox(s, 'u1')).toEqual({ sent: 0, failed: 0, offline: true });
    expect((await outbox.list('u1')).map((e) => [e.id, e.status, e.attempts])).toEqual([
      ['a1', 'pending', 0],
      ['a2', 'pending', 0],
    ]);
    offline = false;
    expect(await flushOutbox(s, 'u1')).toEqual({ sent: 2, failed: 0, offline: false });
    expect(calls).toEqual(['a1', 'a2']);
    expect(await outbox.list('u1')).toEqual([]);
    // Avis « audit enregistré après reconnexion » (ADR-0037) : rien tant que rien n'est envoyé, puis un appel groupé.
    expect(synced).toEqual([['a1', 'a2']]);
  });

  it('avis des audits synchronisés : au mieux, sans bloquer ni fausser la synchronisation', async () => {
    const { outbox, synced, services: s } = services(
      async (p) => (p as { id: string }).id,
      async () => {
        throw new DataError('network');
      },
    );
    await outbox.put(entry('a1'));
    expect(await flushOutbox(s, 'u1')).toEqual({ sent: 1, failed: 0, offline: false });
    expect(synced).toEqual([['a1']]);
    expect(await outbox.list('u1')).toEqual([]);
  });

  it('erreur passagère : reste en attente ; refus du serveur : en échec, les suivantes continuent', async () => {
    const answers: Record<string, () => never | string> = {
      a1: () => {
        throw new DataError('forbidden');
      },
      a2: () => 'a2',
      a3: () => {
        throw new Error('500');
      },
    };
    const { outbox, synced, services: s } = services(async (p) => (answers[(p as { id: string }).id] as () => string)());
    for (const id of ['a1', 'a2', 'a3']) await outbox.put(entry(id));
    expect(await flushOutbox(s, 'u1')).toEqual({ sent: 1, failed: 1, offline: true });
    const left = await outbox.list('u1');
    expect(left.map((e) => [e.id, e.status, e.error, e.attempts])).toEqual([
      ['a1', 'failed', 'forbidden', 1],
      ['a3', 'pending', null, 1],
    ]);
    // Seul l'audit enregistré donne un avis, même quand l'envoi s'arrête ensuite.
    expect(synced).toEqual([['a2']]);
    // Les opérations en échec ne sont pas renvoyées automatiquement.
    expect(await flushOutbox(s, 'u1')).toEqual({ sent: 0, failed: 0, offline: true });
  });
});
