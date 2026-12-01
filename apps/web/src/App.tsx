import { lazy, Suspense, useEffect, useState } from 'react';
import { LoadingState } from './components/ui';
import { useThemePreference } from './hooks/useThemePreference';
import { LABORATOIRE_ROUTE } from './lab/enabled';
import { BootPage } from './pages/BootPage';
import { DesignSystemPage } from './pages/DesignSystemPage';

// Chargé à la demande et seulement si le laboratoire est inclus dans ce build (ADR-0015). La condition est écrite
// ici en toutes lettres (et non importée) : Vite la remplace par une constante et le chunk n'est alors pas produit.
const LaboratoirePage =
  import.meta.env.DEV || import.meta.env.VITE_LABORATOIRE === '1'
    ? lazy(() => import('./pages/laboratoire/LaboratoirePage').then((m) => ({ default: m.LaboratoirePage })))
    : null;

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
      ) : route === LABORATOIRE_ROUTE && LaboratoirePage !== null ? (
        <Suspense fallback={<LoadingState label="Chargement du laboratoire…" />}>
          <LaboratoirePage />
        </Suspense>
      ) : (
        <BootPage theme={theme} onThemeChange={setTheme} />
      )}
    </>
  );
}
