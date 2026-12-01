import { createContext, useContext, type ReactNode } from 'react';
import { useThemePreference } from '../hooks/useThemePreference';
import type { ThemePreference } from './theme';

type ThemeContextValue = { readonly theme: ThemePreference; readonly setTheme: (theme: ThemePreference) => void };

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Préférence de thème partagée par toutes les pages (clair par défaut, sombre, système). */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useThemePreference();
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (value === null) throw new Error('useTheme doit être utilisé sous ThemeProvider');
  return value;
}
