import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { createSupabaseBrandRepository, parseFonts, validateBrandKit } from './brand';
import { DataError } from './profiles';

function stubClient(result: { data: unknown; error: unknown }) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'upsert', 'delete']) builder[m] = (...args: unknown[]) => (calls.push([m, ...args]), builder);
  builder.maybeSingle = async () => result;
  builder.then = (resolve: (v: unknown) => unknown) => resolve(result);
  const client = { from: (t: string) => (calls.push(['from', t]), builder) } as unknown as SupabaseClient;
  return { client, calls };
}

describe('kit de marque : règles et dépôt (ADR-0033)', () => {
  it('palette hexadécimale (8 couleurs au plus), 6 polices, notes bornées', () => {
    const ok = { brandName: null, palette: ['#041B3D', '#59dfbe'], fonts: ['Inter'], notes: null };
    expect(validateBrandKit(ok)).toBeNull();
    expect(validateBrandKit({ ...ok, brandName: 'Maison Lysa' })).toBeNull();
    expect(validateBrandKit({ ...ok, brandName: '   ' })).toEqual(new DataError('invalid'));
    expect(validateBrandKit({ ...ok, brandName: 'x'.repeat(121) })).toEqual(new DataError('invalid'));
    expect(validateBrandKit({ ...ok, palette: ['#04F'] })).toEqual(new DataError('invalid'));
    expect(validateBrandKit({ ...ok, palette: Array.from({ length: 9 }, () => '#000000') })).toEqual(new DataError('invalid'));
    expect(validateBrandKit({ ...ok, fonts: Array.from({ length: 7 }, (_, i) => `F${i}`) })).toEqual(new DataError('invalid'));
    expect(validateBrandKit({ ...ok, notes: 'x'.repeat(2001) })).toEqual(new DataError('invalid'));
  });

  it('polices saisies séparées par des virgules : nettoyées, sans doublon', () => {
    expect(parseFonts(' Inter ,  Playfair   Display,, inter ,Lato ')).toEqual(['Inter', 'Playfair Display', 'Lato']);
    expect(parseFonts('')).toEqual([]);
  });

  it('lecture du kit et du logo ; logo du préparateur retiré par suppression de sa ligne', async () => {
    const kit = stubClient({ data: { brand_name: 'Maison Lysa', palette: ['#041B3D'], fonts: ['Inter'], notes: null, logo_png: 'iVBORw0KGgo', logo_sha256: 'ab' }, error: null });
    expect(await createSupabaseBrandRepository(kit.client).kit('w1')).toEqual({
      brandName: 'Maison Lysa',
      palette: ['#041B3D'],
      fonts: ['Inter'],
      notes: null,
      logo: { png: 'iVBORw0KGgo', sha256: 'ab' },
    });
    const none = stubClient({ data: null, error: null });
    expect(await createSupabaseBrandRepository(none.client).kit('w1')).toBeNull();

    const save = stubClient({ data: null, error: null });
    await createSupabaseBrandRepository(save.client).saveKit('w1', { brandName: 'Maison Lysa', palette: [], fonts: ['Inter'], notes: 'Ton chaleureux' });
    expect(save.calls).toContainEqual([
      'upsert',
      { workspace_id: 'w1', brand_name: 'Maison Lysa', palette: [], fonts: ['Inter'], notes: 'Ton chaleureux' },
      { onConflict: 'workspace_id' },
    ]);
    await expect(createSupabaseBrandRepository(save.client).saveKit('w1', { brandName: null, palette: ['bleu'], fonts: [], notes: null })).rejects.toEqual(
      new DataError('invalid'),
    );

    const remove = stubClient({ data: null, error: null });
    await createSupabaseBrandRepository(remove.client).setMyLogo('u1', null);
    expect(remove.calls).toEqual([['from', 'profile_logos'], ['delete'], ['eq', 'user_id', 'u1']]);
  });
});
