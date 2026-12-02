import type { SupabaseClient } from '@supabase/supabase-js';

/** Modes de compte (table profiles.account_mode) ; l'agence est simplifiée en V1. */
export type AccountMode = 'business' | 'creator' | 'smm' | 'agency';

export type Profile = {
  readonly id: string;
  readonly displayName: string | null;
  /** null tant que le mode n'a pas été choisi à l'onboarding. */
  readonly accountMode: AccountMode | null;
};

export const DISPLAY_NAME_MAX = 80;

export const ACCOUNT_MODE_LABELS: Readonly<Record<AccountMode, string>> = {
  business: 'Entreprise',
  creator: 'Créateur de contenu',
  smm: 'Social Media Manager',
  agency: 'Agence',
};

export interface ProfileRepository {
  get(userId: string): Promise<Profile>;
  updateDisplayName(userId: string, displayName: string): Promise<Profile>;
  setAccountMode(userId: string, mode: AccountMode): Promise<Profile>;
}

export class DataError extends Error {
  constructor(
    readonly kind: 'network' | 'forbidden' | 'not_found' | 'invalid' | 'duplicate' | 'conflict' | 'unknown',
    message?: string,
  ) {
    super(message ?? kind);
    this.name = 'DataError';
  }
}

const MODES: readonly AccountMode[] = ['business', 'creator', 'smm', 'agency'];

type ProfileRow = { id: string; display_name: string | null; account_mode: string | null };

function toProfile(row: ProfileRow): Profile {
  const mode = MODES.find((m) => m === row.account_mode) ?? null;
  return { id: row.id, displayName: row.display_name, accountMode: mode };
}

/** Erreur PostgREST ou réseau → catégorie affichable (jamais le message brut du serveur). */
export function classifyDataError(error: { code?: string; message?: string } | null | undefined): DataError {
  if (!error) return new DataError('unknown');
  const code = error.code ?? '';
  if (code === '42501' || code === 'PGRST301' || code === '401' || code === '403') return new DataError('forbidden');
  if (code === 'PGRST116') return new DataError('not_found');
  if (code === '23505') return new DataError('duplicate');
  if (code.startsWith('22') || code.startsWith('23')) return new DataError('invalid');
  if (/fetch|network|Failed to fetch/i.test(error.message ?? '')) return new DataError('network');
  return new DataError('unknown');
}

export function createSupabaseProfileRepository(client: SupabaseClient): ProfileRepository {
  return {
    async get(userId) {
      const { data, error } = await client.from('profiles').select('id, display_name, account_mode').eq('id', userId).single();
      if (error || !data) throw classifyDataError(error);
      return toProfile(data as ProfileRow);
    },
    async updateDisplayName(userId, displayName) {
      const value = displayName.trim();
      if (value.length === 0 || [...value].length > DISPLAY_NAME_MAX) throw new DataError('invalid');
      const { data, error } = await client
        .from('profiles')
        .update({ display_name: value })
        .eq('id', userId)
        .select('id, display_name, account_mode')
        .single();
      if (error || !data) throw classifyDataError(error);
      return toProfile(data as ProfileRow);
    },
    async setAccountMode(userId, mode) {
      if (!MODES.includes(mode)) throw new DataError('invalid');
      const { data, error } = await client
        .from('profiles')
        .update({ account_mode: mode })
        .eq('id', userId)
        .select('id, display_name, account_mode')
        .single();
      if (error || !data) throw classifyDataError(error);
      return toProfile(data as ProfileRow);
    },
  };
}
