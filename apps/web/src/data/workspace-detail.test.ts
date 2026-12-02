import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { canManage, createSupabaseWorkspaceDetailRepository, validateObjective, validateProfile, type BusinessProfile } from './workspace-detail';

/** Client PostgREST minimal : enregistre chaque appel et renvoie les résultats prévus, dans l'ordre. */
function stubClient(results: { data: unknown; error: unknown }[]) {
  const calls: unknown[][] = [];
  let i = 0;
  const next = () => results[Math.min(i++, results.length - 1)];
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'update', 'insert', 'upsert', 'delete', 'order']) {
    builder[m] = (...args: unknown[]) => (calls.push([m, ...args]), builder);
  }
  builder.maybeSingle = async () => next();
  builder.then = (resolve: (v: unknown) => unknown) => resolve(next());
  const client = {
    from: (t: string) => (calls.push(['from', t]), builder),
    rpc: async (...args: unknown[]) => (calls.push(['rpc', ...args]), next()),
  } as unknown as SupabaseClient;
  return { client, calls };
}

const profile: BusinessProfile = {
  sectorId: 'mode',
  country: 'BF',
  city: 'Ouagadougou',
  timezone: 'Africa/Ouagadougou',
  description: null,
  audience: null,
  contactEmail: 'contact@lysa.bf',
  contactPhone: '+226 70 00 00 00',
  website: 'https://lysa.bf',
};

describe('fiche d’espace', () => {
  it('assemble l’espace, le profil, les objectifs triés et les profils actifs', async () => {
    const { client } = stubClient([
      {
        data: {
          id: 'w1',
          name: 'Maison Lysa',
          type: 'prospect',
          status: 'active',
          business_profiles: { sector_id: 'mode', country: 'BF', city: null, timezone: 'Africa/Ouagadougou' },
          business_objectives: [
            { id: 'o2', objective: 'B', metric: null, target: '1500.5', deadline: null, status: 'active', created_at: '2026-12-02' },
            { id: 'o1', objective: 'A', metric: 'commandes', target: null, deadline: '2027-03-31', status: 'achieved', created_at: '2026-12-01' },
          ],
          social_accounts: [
            { id: 's1', platform: 'Instagram', profile_url: 'https://instagram.com/lysa', handle: '@lysa', status: 'active' },
            { id: 's2', platform: 'Facebook', profile_url: 'https://facebook.com/old', handle: null, status: 'archived' },
          ],
        },
        error: null,
      },
      { data: { role: 'owner' }, error: null },
    ]);
    const w = await createSupabaseWorkspaceDetailRepository(client).get('w1', 'u1');
    expect(w.role).toBe('owner');
    expect(w.profile?.city).toBeNull();
    expect(w.objectives.map((o) => [o.id, o.target])).toEqual([
      ['o1', null],
      ['o2', 1500.5],
    ]);
    expect(w.socialAccounts.map((a) => a.id)).toEqual(['s1']);
    expect(canManage(w)).toBe(true);
    expect(canManage({ ...w, archived: true })).toBe(false);
    expect(canManage({ ...w, role: 'viewer' })).toBe(false);
  });

  it('espace invisible (RLS) : introuvable', async () => {
    const { client } = stubClient([{ data: null, error: null }]);
    await expect(createSupabaseWorkspaceDetailRepository(client).get('w9', 'u1')).rejects.toMatchObject({ kind: 'not_found' });
  });

  it('enregistre le profil d’activité par upsert sur l’espace, champs vides → null', async () => {
    const { client, calls } = stubClient([{ data: null, error: null }]);
    await createSupabaseWorkspaceDetailRepository(client).updateProfile('w1', { ...profile, city: '  ', description: ' Pagnes ' });
    expect(calls).toContainEqual([
      'upsert',
      expect.objectContaining({ workspace_id: 'w1', city: null, description: 'Pagnes', contact_email: 'contact@lysa.bf' }),
      { onConflict: 'workspace_id' },
    ]);
  });

  it('normalise l’adresse d’un profil social et refuse un domaine étranger sans appel', async () => {
    const { client, calls } = stubClient([{ data: null, error: null }]);
    const repo = createSupabaseWorkspaceDetailRepository(client);
    await repo.addSocialAccount('w1', { platform: 'Instagram', profileUrl: 'https://instagram.com/lysa?igsh=1', handle: ' ' });
    expect(calls).toContainEqual(['insert', { workspace_id: 'w1', platform: 'Instagram', profile_url: 'https://instagram.com/lysa', handle: null }]);
    const before = calls.length;
    await expect(repo.addSocialAccount('w1', { platform: 'Instagram', profileUrl: 'https://evil.bf/x', handle: null })).rejects.toMatchObject({
      kind: 'invalid',
    });
    expect(calls).toHaveLength(before);
  });

  it('doublon signalé comme tel, fonctions de conversion et d’archivage appelées', async () => {
    const { client, calls } = stubClient([
      { data: null, error: { code: '23505', message: 'duplicate key' } },
      { data: null, error: null },
      { data: null, error: null },
    ]);
    const repo = createSupabaseWorkspaceDetailRepository(client);
    await expect(repo.addSocialAccount('w1', { platform: 'TikTok', profileUrl: 'https://tiktok.com/@lysa', handle: null })).rejects.toMatchObject({
      kind: 'duplicate',
    });
    await repo.convertProspect('w1');
    await repo.setArchived('w1', true);
    expect(calls).toContainEqual(['rpc', 'convert_prospect_to_client', { p_workspace: 'w1' }]);
    expect(calls).toContainEqual(['rpc', 'set_workspace_archived', { p_workspace: 'w1', p_archived: true }]);
  });

  it('contrôles identiques aux contraintes SQL', () => {
    expect(validateProfile(profile)).toBeNull();
    for (const bad of [
      { country: 'bf' },
      { contactEmail: 'pas-un-email' },
      { contactPhone: '70-ab' },
      { website: 'lysa.bf' },
      { description: 'x'.repeat(2001) },
      { audience: 'x'.repeat(1001) },
    ]) {
      expect(validateProfile({ ...profile, ...bad })?.kind).toBe('invalid');
    }
    const objective = { objective: 'Plus de commandes', metric: null, target: 0, deadline: '2027-01-31' };
    expect(validateObjective(objective)).toBeNull();
    for (const bad of [{ objective: ' ' }, { target: -1 }, { target: Number.NaN }, { deadline: '31/01/2027' }, { metric: 'x'.repeat(121) }]) {
      expect(validateObjective({ ...objective, ...bad })?.kind).toBe('invalid');
    }
  });
});
