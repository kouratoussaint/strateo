import { render } from '@testing-library/react';
import type { Persister } from '@tanstack/react-query-persist-client';
import { StrictMode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../App';
import type { AppServices } from '../app/services';
import type { SoundPlayer } from '../settings/sounds';

/** Expose l'adresse courante du routeur mémoire pour les assertions. */
export const location = { current: '' };

const recordLocation = (path: string) => {
  location.current = path;
};

/**
 * Relève l'adresse pendant le rendu (et non dans un effet) : elle est donc à jour dès que la nouvelle page est
 * affichée, sans course entre l'assertion et l'effet.
 */
function LocationProbe({ onChange }: { onChange: (path: string) => void }) {
  const l = useLocation();
  onChange(`${l.pathname}${l.search}`);
  return null;
}

/** Lecteur muet par défaut : jsdom ne sait pas lire l'audio. */
const silent: SoundPlayer = () => undefined;

/** Rend l'application complète (mode strict compris) à l'adresse indiquée, avec des services de test. */
export function renderApp(
  path: string,
  services: AppServices,
  options: { soundPlayer?: SoundPlayer; queryPersister?: Persister; dataSchema?: string } = {},
) {
  return render(
    <StrictMode>
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe onChange={recordLocation} />
        <App
          services={services}
          soundPlayer={options.soundPlayer ?? silent}
          queryPersister={options.queryPersister}
          dataSchema={options.dataSchema}
        />
      </MemoryRouter>
    </StrictMode>,
  );
}
