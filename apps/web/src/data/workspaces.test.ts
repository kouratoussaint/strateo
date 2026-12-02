import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { COUNTRIES, TIMEZONES } from './geo';
import { createSupabaseWorkspaceRepository, validateSetup, type SetupWorkspaceInput } from './workspaces';

function stubClient(result: { data: unknown; error: unknown }) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'order']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return method === 'order' ? Promise.resolve(result) : builder;
    };
  }
  const client = {
    from: (table: string) => (calls.push(['from', table]), builder),
    rpc: vi.fn(async (...args: unknown[]) => (calls.push(['rpc', ...args]), result)),
  } as unknown as SupabaseClient;
  return { client, calls };
}

const input: SetupWorkspaceInput = {
  id: '6f1c2a5e-8a0b-4d61-9a3e-0c1d2e3f4a5b',
  name: '  Boutique Awa ',
  type: 'business',
  sectorId: 'mode',
  country: 'BF',
  city: '  ',
  timezone: 'Africa/Ouagadougou',
};

describe('espaces', () => {
  it('liste les espaces avec leur profil d’activité (objet ou tableau)', async () => {
    const { client, calls } = stubClient({
      data: [
        { id: 'w1', name: 'A', type: 'business', status: 'active', business_profiles: { sector_id: 'mode', country: 'BF', city: 'Ouaga' } },
        { id: 'w2', name: 'B', type: 'prospect', status: 'archived', business_profiles: [] },
      ],
      error: null,
    });
    expect(await createSupabaseWorkspaceRepository(client).listMine()).toEqual([
      { id: 'w1', name: 'A', type: 'business', archived: false, sectorId: 'mode', country: 'BF', city: 'Ouaga' },
      { id: 'w2', name: 'B', type: 'prospect', archived: true, sectorId: null, country: null, city: null },
    ]);
    expect(calls).toContainEqual(['from', 'workspaces']);
  });

  it('crée l’espace par la fonction idempotente, valeurs nettoyées', async () => {
    const { client, calls } = stubClient({ data: input.id, error: null });
    expect(await createSupabaseWorkspaceRepository(client).setup(input)).toBe(input.id);
    expect(calls).toContainEqual([
      'rpc',
      'setup_workspace',
      {
        p_id: input.id,
        p_name: 'Boutique Awa',
        p_type: 'business',
        p_sector: 'mode',
        p_country: 'BF',
        p_city: null,
        p_timezone: 'Africa/Ouagadougou',
      },
    ]);
  });

  it('refuse localement une saisie invalide, sans appel', async () => {
    const { client, calls } = stubClient({ data: null, error: null });
    const repo = createSupabaseWorkspaceRepository(client);
    for (const bad of [{ name: ' ' }, { name: 'x'.repeat(121) }, { country: 'bf' }, { city: 'x'.repeat(121) }]) {
      expect(validateSetup({ ...input, ...bad })?.kind).toBe('invalid');
      await expect(repo.setup({ ...input, ...bad })).rejects.toMatchObject({ kind: 'invalid' });
    }
    expect(calls).toEqual([]);
  });

  it('traduit une erreur du serveur', async () => {
    const { client } = stubClient({ data: null, error: { code: '22023', message: 'secteur inconnu' } });
    await expect(createSupabaseWorkspaceRepository(client).setup(input)).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('lit les secteurs dans l’ordre du référentiel', async () => {
    const { client, calls } = stubClient({ data: [{ id: 'restaurant', label: 'Restauration' }], error: null });
    expect(await createSupabaseWorkspaceRepository(client).sectors()).toEqual([{ id: 'restaurant', label: 'Restauration' }]);
    expect(calls).toContainEqual(['order', 'position', { ascending: true }]);
  });
});

describe('pays et fuseaux', () => {
  it('codes ISO uniques, fuseaux IANA reconnus par le moteur JavaScript', () => {
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
    for (const c of COUNTRIES) {
      expect(c.code).toMatch(/^[A-Z]{2}$/);
      expect(() => new Intl.DateTimeFormat('fr', { timeZone: c.timezone })).not.toThrow();
    }
    expect(TIMEZONES).toContain('Africa/Ouagadougou');
  });
});
