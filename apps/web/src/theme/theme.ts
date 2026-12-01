/** Préférence de thème : clair par défaut, sombre ou système (docs/05-ux-design.md). */
export type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'strateo.theme';
export const DEFAULT_THEME: ThemePreference = 'light';

const isPreference = (v: unknown): v is ThemePreference => v === 'light' || v === 'dark' || v === 'system';

/** Lecture tolérante : le stockage peut être indisponible ou vidé (PWA, navigation privée). */
export function readThemePreference(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): ThemePreference {
  try {
    const v = storage?.getItem(STORAGE_KEY);
    return isPreference(v) ? v : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function writeThemePreference(pref: ThemePreference, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(STORAGE_KEY, pref);
  } catch {
    // Stockage indisponible : la préférence reste valable pour la session.
  }
}

/** "system" laisse la media query prefers-color-scheme décider (voir tokens.css). */
export function applyTheme(pref: ThemePreference, root: HTMLElement = document.documentElement): void {
  if (pref === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', pref);
}
