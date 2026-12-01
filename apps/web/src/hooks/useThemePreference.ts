import { useEffect, useState } from 'react';
import { applyTheme, readThemePreference, writeThemePreference, type ThemePreference } from '../theme/theme';

/** Préférence de thème mémorisée et appliquée au document (clair par défaut). */
export function useThemePreference(): [ThemePreference, (pref: ThemePreference) => void] {
  const [theme, setTheme] = useState<ThemePreference>(() => readThemePreference());
  useEffect(() => {
    applyTheme(theme);
    writeThemePreference(theme);
  }, [theme]);
  return [theme, setTheme];
}
