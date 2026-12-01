import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { classifyDataError, createSupabaseProfileRepository, DataError } from './profiles';
import { DATA_ERROR_MESSAGES, dataErrorMessage } from './messages';

/** Chaîne PostgREST minimale : from().select().eq().single() et from().update().eq().select().single(). */
function stubClient(result: { data: unknown; error: unknown }) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'update']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.single = vi.fn(async () => result);
  const client = { from: (table: string) => (calls.push(['from', table]), builder) } as unknown as SupabaseClient;
  return { client, calls };
}

describe('profils', () => {
  it('lit le profil de l’utilisateur et ignore un mode inconnu', async () => {
    const { client, calls } = stubClient({ data: { id: 'u1', display_name: 'Awa', account_mode: 'pirate' }, error: null });
    expect(await createSupabaseProfileRepository(client).get('u1')).toEqual({ id: 'u1', displayName: 'Awa', accountMode: null });
    expect(calls).toContainEqual(['eq', 'id', 'u1']);
  });

  it('met à jour le nom affiché nettoyé', async () => {
    const { client, calls } = stubClient({ data: { id: 'u1', display_name: 'Awa B.', account_mode: 'smm' }, error: null });
    const profile = await createSupabaseProfileRepository(client).updateDisplayName('u1', '  Awa B. ');
    expect(profile).toEqual({ id: 'u1', displayName: 'Awa B.', accountMode: 'smm' });
    expect(calls).toContainEqual(['update', { display_name: 'Awa B.' }]);
  });

  it('refuse un nom vide ou trop long sans appeler le serveur', async () => {
    const { client, calls } = stubClient({ data: null, error: null });
    const repo = createSupabaseProfileRepository(client);
    await expect(repo.updateDisplayName('u1', '   ')).rejects.toMatchObject({ kind: 'invalid' });
    await expect(repo.updateDisplayName('u1', 'x'.repeat(81))).rejects.toMatchObject({ kind: 'invalid' });
    expect(calls).toEqual([]);
  });

  it('traduit les erreurs du serveur sans afficher leur texte', async () => {
    const { client } = stubClient({ data: null, error: { code: '42501', message: 'permission denied for table profiles' } });
    const error = await createSupabaseProfileRepository(client).get('u2').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DataError);
    expect(dataErrorMessage(error)).toBe(DATA_ERROR_MESSAGES.forbidden);
    expect(dataErrorMessage(new Error('boom'))).toBe(DATA_ERROR_MESSAGES.unknown);
  });

  it.each([
    [{ code: 'PGRST116' }, 'not_found'],
    [{ code: '23514' }, 'invalid'],
    [{ code: '22001' }, 'invalid'],
    [{ code: '', message: 'TypeError: Failed to fetch' }, 'network'],
    [null, 'unknown'],
  ])('%j → %s', (error, kind) => {
    expect(classifyDataError(error).kind).toBe(kind);
  });
});
