import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { readThemePreference } from './theme/theme';

describe('App (amorçage)', () => {
  it('affiche le logo original avec une alternative textuelle', () => {
    render(<App />);
    expect(screen.getByRole('img', { name: /Votre stratégie digitale, intelligemment/ })).toBeInTheDocument();
  });

  it("n'affiche aucune statistique ni score", () => {
    render(<App />);
    expect(document.body.textContent).not.toMatch(/\d+\s*\/\s*100|%/);
  });

  it('utilise le thème clair par défaut', () => {
    render(<App />);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(screen.getByRole('button', { name: 'Clair' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('bascule en sombre puis en système et mémorise le choix', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Sombre' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(readThemePreference()).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Système' }));
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(readThemePreference()).toBe('system');
  });

  it("propose un lien d'évitement pour la navigation clavier", () => {
    render(<App />);
    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toHaveAttribute('href', '#contenu');
  });
});

describe('préférence de thème', () => {
  it('revient au thème clair si le stockage est indisponible ou corrompu', () => {
    const broken = { getItem: () => { throw new Error('indisponible'); } };
    expect(readThemePreference(broken)).toBe('light');
    expect(readThemePreference({ getItem: () => 'violet' })).toBe('light');
  });
});
