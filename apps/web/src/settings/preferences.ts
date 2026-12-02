/** Préférences de confort, propres à l'appareil (aucune donnée envoyée). Sons désactivés par défaut (05-ux-design). */
export type MotionPreference = 'system' | 'reduce';

export type Preferences = {
  readonly sounds: boolean;
  /** Volume 0–1. */
  readonly volume: number;
  /** « system » suit le réglage de l'appareil ; « reduce » réduit toujours les animations. */
  readonly motion: MotionPreference;
  /** Son « tap » à chaque appui sur un bouton, si les sons sont activés (désactivé par défaut, ADR-0051). */
  readonly tapSounds: boolean;
};

export const DEFAULT_PREFERENCES: Preferences = { sounds: false, volume: 0.6, motion: 'system', tapSounds: false };

const KEY = 'strateo.preferences';

/** Lecture tolérante : valeur absente, illisible ou hors bornes → valeur par défaut. */
export function readPreferences(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Preferences {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const p = JSON.parse(raw) as Partial<Record<keyof Preferences, unknown>>;
    return {
      sounds: typeof p.sounds === 'boolean' ? p.sounds : DEFAULT_PREFERENCES.sounds,
      volume: typeof p.volume === 'number' && p.volume >= 0 && p.volume <= 1 ? p.volume : DEFAULT_PREFERENCES.volume,
      motion: p.motion === 'reduce' || p.motion === 'system' ? p.motion : DEFAULT_PREFERENCES.motion,
      tapSounds: typeof p.tapSounds === 'boolean' ? p.tapSounds : DEFAULT_PREFERENCES.tapSounds,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function writePreferences(p: Preferences, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(KEY, JSON.stringify(p));
  } catch {
    // Stockage indisponible (navigation privée) : la préférence vaut pour la session seulement.
  }
}

/** Réduction des animations décidée par l'application (en plus du réglage système, toujours respecté). */
export function applyMotion(motion: MotionPreference, root: HTMLElement | undefined = globalThis.document?.documentElement): void {
  if (!root) return;
  if (motion === 'reduce') root.setAttribute('data-motion', 'reduce');
  else root.removeAttribute('data-motion');
}
