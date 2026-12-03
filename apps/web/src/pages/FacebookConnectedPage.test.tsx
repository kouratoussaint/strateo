import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { FacebookConnectedPage } from './FacebookConnectedPage';

const at = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/facebook-connecte" element={<FacebookConnectedPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe('retour de la connexion Facebook (ADR-0056)', () => {
  it('réussie : invite à fermer, fenêtre ouverte par Stratéo fermée seule', () => {
    vi.useFakeTimers();
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    Object.defineProperty(window, 'opener', { value: {}, configurable: true });
    at('/facebook-connecte?statut=ok');
    expect(screen.getByRole('heading', { level: 1, name: 'Connexion Facebook réussie' })).toBeInTheDocument();
    vi.advanceTimersByTime(1600);
    expect(close).toHaveBeenCalled();
    Object.defineProperty(window, 'opener', { value: null, configurable: true });
    close.mockRestore();
    vi.useRealTimers();
  });

  it('annulée : rien n’est connecté', () => {
    at('/facebook-connecte?statut=annule');
    expect(screen.getByRole('heading', { level: 1, name: 'Connexion Facebook annulée' })).toBeInTheDocument();
    expect(screen.getByText(/Aucune Page n’a été connectée/)).toBeInTheDocument();
  });
});
