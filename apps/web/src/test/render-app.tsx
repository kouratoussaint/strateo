import { render } from '@testing-library/react';
import { StrictMode, useEffect } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../App';
import type { AppServices } from '../app/services';

/** Expose l'adresse courante du routeur mémoire pour les assertions. */
export const location = { current: '' };

const recordLocation = (path: string) => {
  location.current = path;
};

function LocationProbe({ onChange }: { onChange: (path: string) => void }) {
  const l = useLocation();
  useEffect(() => onChange(`${l.pathname}${l.search}`), [l, onChange]);
  return null;
}

/** Rend l'application complète (mode strict compris) à l'adresse indiquée, avec des services de test. */
export function renderApp(path: string, services: AppServices) {
  return render(
    <StrictMode>
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe onChange={recordLocation} />
        <App services={services} />
      </MemoryRouter>
    </StrictMode>,
  );
}
