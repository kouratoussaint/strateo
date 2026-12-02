import type { SupabaseClient } from '@supabase/supabase-js';
import type { Logo } from '../brand/logo';
import { classifyDataError, DataError } from './profiles';

/** Limites de l'interface (le serveur accepte jusqu'à 12 couleurs). */
export const PALETTE_MAX = 8;
export const FONTS_MAX = 6;
export const FONT_NAME_MAX = 80;
export const BRAND_NOTES_MAX = 2000;

/** Kit de marque d'un espace (ADR-0033). */
export type BrandKit = {
  /** Nom de la marque tel qu'il doit apparaître (comparé au nom du profil par l'audit, ADR-0054) ; null si non saisi. */
  readonly brandName: string | null;
  readonly palette: readonly string[];
  readonly fonts: readonly string[];
  readonly notes: string | null;
  readonly logo: Logo | null;
};

export type BrandKitPatch = Omit<BrandKit, 'logo'>;

export const EMPTY_BRAND_KIT: BrandKit = { brandName: null, palette: [], fonts: [], notes: null, logo: null };
export const BRAND_NAME_MAX = 120;

export interface BrandRepository {
  /** Kit de l'espace, ou null s'il n'a jamais été renseigné. */
  kit(workspaceId: string): Promise<BrandKit | null>;
  /** Palette, polices et notes (le logo n'est pas modifié). */
  saveKit(workspaceId: string, patch: BrandKitPatch): Promise<void>;
  /** Logo du client ; null le retire. */
  setKitLogo(workspaceId: string, logo: Logo | null): Promise<void>;
  /** Logo du préparateur des rapports (propre au compte), ou null. */
  myLogo(userId: string): Promise<Logo | null>;
  setMyLogo(userId: string, logo: Logo | null): Promise<void>;
}

const HEX = /^#[0-9A-Fa-f]{6}$/;

/** Mêmes règles que les contraintes SQL (le serveur reste juge). */
export function validateBrandKit(p: BrandKitPatch): DataError | null {
  if (p.palette.length > PALETTE_MAX || p.palette.some((c) => !HEX.test(c))) return new DataError('invalid');
  if (p.fonts.length > FONTS_MAX || p.fonts.some((f) => f.trim() === '' || [...f].length > FONT_NAME_MAX)) return new DataError('invalid');
  if (p.notes !== null && [...p.notes].length > BRAND_NOTES_MAX) return new DataError('invalid');
  if (p.brandName !== null && (p.brandName.trim() === '' || [...p.brandName.trim()].length > BRAND_NAME_MAX)) return new DataError('invalid');
  return null;
}

/** Polices saisies séparées par des virgules : nettoyées, sans doublon, dans l'ordre. */
export function parseFonts(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(',')) {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      out.push(name);
    }
  }
  return out;
}

type Row = Record<string, unknown>;
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const logoOf = (png: unknown, sha: unknown): Logo | null =>
  typeof png === 'string' && typeof sha === 'string' ? { png, sha256: sha } : null;

export function createSupabaseBrandRepository(client: SupabaseClient): BrandRepository {
  return {
    async kit(workspaceId) {
      const { data, error } = await client
        .from('brand_kits')
        .select('brand_name, palette, fonts, notes, logo_png, logo_sha256')
        .eq('workspace_id', workspaceId)
        .maybeSingle();
      if (error) throw classifyDataError(error);
      if (!data) return null;
      const row = data as Row;
      return {
        brandName: (row.brand_name as string | null) ?? null,
        palette: strings(row.palette),
        fonts: strings(row.fonts),
        notes: (row.notes as string | null) ?? null,
        logo: logoOf(row.logo_png, row.logo_sha256),
      };
    },
    async saveKit(workspaceId, patch) {
      const invalid = validateBrandKit(patch);
      if (invalid) throw invalid;
      const { error } = await client
        .from('brand_kits')
        .upsert(
          { workspace_id: workspaceId, brand_name: patch.brandName, palette: patch.palette, fonts: patch.fonts, notes: patch.notes },
          { onConflict: 'workspace_id' },
        );
      if (error) throw classifyDataError(error);
    },
    async setKitLogo(workspaceId, logo) {
      const { error } = await client
        .from('brand_kits')
        .upsert({ workspace_id: workspaceId, logo_png: logo?.png ?? null, logo_sha256: logo?.sha256 ?? null }, { onConflict: 'workspace_id' });
      if (error) throw classifyDataError(error);
    },
    async myLogo(userId) {
      const { data, error } = await client.from('profile_logos').select('logo_png, logo_sha256').eq('user_id', userId).maybeSingle();
      if (error) throw classifyDataError(error);
      return data ? logoOf((data as Row).logo_png, (data as Row).logo_sha256) : null;
    },
    async setMyLogo(userId, logo) {
      const { error } = logo
        ? await client.from('profile_logos').upsert({ user_id: userId, logo_png: logo.png, logo_sha256: logo.sha256 }, { onConflict: 'user_id' })
        : await client.from('profile_logos').delete().eq('user_id', userId);
      if (error) throw classifyDataError(error);
    },
  };
}
