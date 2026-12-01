import { useEffect, useState } from 'react';
import { useThemePreference } from './hooks/useThemePreference';
import { BootPage } from './pages/BootPage';
import { DesignSystemPage } from './pages/DesignSystemPage';

const currentRoute = () => (typeof window !== 'undefined' ? window.location.hash : '');

/** Navigation minimale par ancre en attendant React Router (phase 10). */
export function App() {
  const [theme, setTheme] = useThemePreference();
  const [route, setRoute] = useState(currentRoute);

  useEffect(() => {
    const onHash = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <>
      <a
        href="#contenu"
        onClick={(event) => {
          // Ne pas modifier l'ancre : elle sert à la navigation entre pages.
          event.preventDefault();
          document.getElementById('contenu')?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:rounded-button focus:bg-surface focus:p-3"
      >
        Aller au contenu
      </a>
      {route === '#/design-system' ? (
        <DesignSystemPage theme={theme} onThemeChange={setTheme} />
      ) : (
        <BootPage theme={theme} onThemeChange={setTheme} />
      )}
    </>
  );
}
