import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard } from '../test/fakes';
import { location, renderApp } from '../test/render-app';

function setup() {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account);
  ctx.auth.signInAs(account);
  return ctx;
}

describe('aide', () => {
  it('ouverte depuis le profil : sommaire, règles du score exactes, aucune fonction à venir ; accessible', async () => {
    const { services } = setup();
    const { container } = renderApp('/profil', services);
    fireEvent.click(await screen.findByRole('link', { name: 'Fonctionnement de Stratéo : audit, score, conseils' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Aide' })).toBeInTheDocument();
    expect(location.current).toBe('/aide');
    const toc = screen.getByRole('navigation', { name: 'Sommaire de l’aide' });
    for (const a of within(toc).getAllByRole('link')) {
      const target = a.getAttribute('href')?.slice(1) ?? '';
      expect(document.getElementById(target)).toHaveTextContent(a.textContent ?? '');
    }
    const text = document.body.textContent ?? '';
    // Mêmes seuils que le moteur de score (docs/specifications/04-score.md).
    expect(text).toContain('Sous 40 %, le score n’est pas publié ; sous 80 %, il est signalé comme partiel.');
    expect(text).toContain('90 et plus : excellent ; 80 : très bon ; 65 : bon ; 50 : à améliorer ; en dessous : insuffisant.');
    expect(text).toContain('ne vous demande jamais le mot de passe d’un réseau social');
    expect(text).not.toMatch(/Coach IA|Calendrier éditorial|Studio|bientôt|prochainement/i);
    expect(await axeViolations(container)).toEqual([]);
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: 'Conseils' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Conseils' })).toBeInTheDocument();
  });
});
