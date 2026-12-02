import type { SupabaseClient } from '@supabase/supabase-js';
import { VERSION_KEYS, VERSION_PATTERN, type AppVersions } from './admin';
import { classifyDataError } from './profiles';

/** Version de cette application (package.json). */
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? '0.0.0';

/** Comparaison de versions X.Y.Z (numérique, champ par champ) ; null si l'une est mal formée. Parité Dart. */
export function compareVersions(a: string, b: string): number | null {
  if (!VERSION_PATTERN.test(a) || !VERSION_PATTERN.test(b)) return null;
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

export type UpdateStatus = { readonly kind: 'required' | 'available'; readonly version: string } | null;

/**
 * Invitation à mettre à jour (ADR-0038) : « nécessaire » sous la version minimale publiée, « disponible » sous la
 * dernière version publiée (Android seulement : le Web se met à jour en rechargeant la page).
 */
export function updateStatus(current: string, published: AppVersions, platform: 'web' | 'android'): UpdateStatus {
  const min = platform === 'web' ? published.web_min : published.android_min;
  if (min !== undefined && (compareVersions(current, min) ?? 0) < 0) return { kind: 'required', version: min };
  const latest = platform === 'android' ? published.android_latest : undefined;
  if (latest !== undefined && (compareVersions(current, latest) ?? 0) < 0) return { kind: 'available', version: latest };
  return null;
}

/** Rechargement de la page (remplaçable en test). */
export const pageControls = { reload: (): void => window.location.reload() };

export interface SettingsRepository {
  /** Versions publiées par l'administration (réglage public), vides si aucune. */
  publishedVersions(): Promise<AppVersions>;
}

export function createSupabaseSettingsRepository(client: SupabaseClient): SettingsRepository {
  return {
    async publishedVersions() {
      const { data, error } = await client.from('app_settings').select('value').eq('key', 'app.versions').maybeSingle();
      if (error) throw classifyDataError(error);
      const value = (data?.value ?? {}) as Record<string, unknown>;
      return Object.fromEntries(
        VERSION_KEYS.filter((k) => typeof value[k] === 'string' && VERSION_PATTERN.test(value[k] as string)).map((k) => [k, value[k]]),
      ) as AppVersions;
    },
  };
}
