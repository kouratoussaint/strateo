import { describe, expect, it } from 'vitest';
import { checkSupabaseConfig } from './supabase-config';

const jwt = (payload: object) => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.signature`;
const KEY = 'sb_publishable_2fMsjHPdyYV5OaWnWWxJIA_W5ts-2p4';

describe('configuration publique Supabase', () => {
  it('accepte l’URL HTTPS du projet et la clé publishable', () => {
    expect(checkSupabaseConfig('https://abc.supabase.co/', KEY)).toEqual({
      ok: true,
      config: { url: 'https://abc.supabase.co', publishableKey: KEY },
    });
  });

  it('accepte la pile locale en HTTP sur 127.0.0.1 ou localhost', () => {
    expect(checkSupabaseConfig('http://127.0.0.1:54321', KEY).ok).toBe(true);
    expect(checkSupabaseConfig('http://localhost:54321', KEY).ok).toBe(true);
  });

  it.each([
    [undefined, KEY, 'missing'],
    ['', KEY, 'missing'],
    ['https://abc.supabase.co', '  ', 'missing'],
    ['http://abc.supabase.co', KEY, 'invalid_url'],
    ['https://abc.supabase.co/rest/v1', KEY, 'invalid_url'],
    ['https://user:pass@abc.supabase.co', KEY, 'invalid_url'],
    ['https://abc.supabase.co?x=1', KEY, 'invalid_url'],
    ['pas une adresse', KEY, 'invalid_url'],
    ['ftp://abc.supabase.co', KEY, 'invalid_url'],
  ])('refuse %s / %s (%s)', (url, key, problem) => {
    expect(checkSupabaseConfig(url, key)).toEqual({ ok: false, problem });
  });

  it('refuse toute clé secrète, même fournie par erreur', () => {
    expect(checkSupabaseConfig('https://abc.supabase.co', 'sb_secret_abcdefghijklmnop')).toEqual({ ok: false, problem: 'secret_key' });
    expect(checkSupabaseConfig('https://abc.supabase.co', jwt({ role: 'service_role' }))).toEqual({ ok: false, problem: 'secret_key' });
  });

  it('accepte une ancienne clé anon (JWT) et refuse une clé illisible', () => {
    expect(checkSupabaseConfig('https://abc.supabase.co', jwt({ role: 'anon' })).ok).toBe(true);
    expect(checkSupabaseConfig('https://abc.supabase.co', jwt({ role: 'authenticated' }))).toEqual({ ok: false, problem: 'invalid_key' });
    expect(checkSupabaseConfig('https://abc.supabase.co', 'cle-quelconque')).toEqual({ ok: false, problem: 'invalid_key' });
    expect(checkSupabaseConfig('https://abc.supabase.co', 'sb_publishable_')).toEqual({ ok: false, problem: 'invalid_key' });
  });
});
