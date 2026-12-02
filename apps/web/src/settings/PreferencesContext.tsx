import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { applyMotion, readPreferences, writePreferences, type Preferences } from './preferences';
import { htmlAudioPlayer, type SoundName, type SoundPlayer } from './sounds';
import { TapFeedbackContext } from '../components/ui/tap-feedback';

type Value = {
  readonly preferences: Preferences;
  readonly update: (patch: Partial<Preferences>) => void;
  /** Joue un son si les sons sont activés (sinon ne fait rien). */
  readonly play: (name: SoundName) => void;
  /** Joue un son même désactivé : bouton « Essayer » des réglages. */
  readonly preview: (name: SoundName) => void;
};

const PreferencesContext = createContext<Value | null>(null);

/** Préférences de confort (sons, volume, animations), mémorisées sur l'appareil et appliquées au document. */
export function PreferencesProvider({ children, player = htmlAudioPlayer }: { children: ReactNode; player?: SoundPlayer }) {
  const [preferences, setPreferences] = useState<Preferences>(() => readPreferences());
  useEffect(() => {
    applyMotion(preferences.motion);
    writePreferences(preferences);
  }, [preferences]);
  const update = useCallback((patch: Partial<Preferences>) => setPreferences((p) => ({ ...p, ...patch })), []);
  const play = useCallback((name: SoundName) => (preferences.sounds ? player(name, preferences.volume) : undefined), [player, preferences]);
  const preview = useCallback((name: SoundName) => player(name, preferences.volume), [player, preferences.volume]);
  const value = useMemo(() => ({ preferences, update, play, preview }), [preferences, update, play, preview]);
  const tap = useCallback(() => (preferences.sounds && preferences.tapSounds ? player('tap', preferences.volume) : undefined), [player, preferences]);
  return (
    <PreferencesContext.Provider value={value}>
      <TapFeedbackContext.Provider value={tap}>{children}</TapFeedbackContext.Provider>
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): Value {
  const value = useContext(PreferencesContext);
  if (value === null) throw new Error('usePreferences doit être utilisé sous PreferencesProvider');
  return value;
}

/** Son déclenché par une action de l'utilisateur ; sans fournisseur (pages publiques, tests isolés), aucun son. */
export function useSound(): (name: SoundName) => void {
  const value = useContext(PreferencesContext);
  return value?.play ?? noop;
}

const noop = () => undefined;
