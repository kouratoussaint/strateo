import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard } from '../test/fakes';
import { renderApp } from '../test/render-app';
import { DesignSystemPage } from './DesignSystemPage';

const h1 = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name });

describe('accessibilité (axe-core)', () => {
  it.each([
    ['/connexion', 'Connexion'],
    ['/inscription', 'Créer un compte'],
    ['/mot-de-passe-oublie', 'Mot de passe oublié'],
    ['/reinitialiser', 'Nouveau mot de passe'],
    ['/auth/confirmation', 'Confirmation de l’adresse'],
    ['/confidentialite', 'Confidentialité et utilisation'],
    ['/page-inconnue', 'Page introuvable'],
  ])('%s sans violation', async (path, title) => {
    const { services } = fakeServices();
    const { container } = renderApp(path, services);
    await h1(title);
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each([
    ['/', /^Bonjour/],
    ['/profil', 'Profil'],
  ])('%s (connecté) sans violation', async (path, title) => {
    const ctx = fakeServices();
    const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
    onboard(ctx, account);
    ctx.auth.signInAs(account);
    const { container } = renderApp(path, ctx.services);
    await h1(title);
    await screen.findByText('Votre stratégie digitale, intelligemment.').catch(() => undefined);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('galerie du Design System sans violation', async () => {
    const { container } = render(<DesignSystemPage theme="dark" onThemeChange={() => undefined} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('build sans configuration Supabase', () => {
  it('n’ouvre aucune page connectée et garde les pages publiques', async () => {
    const view = render(
      <MemoryRouter initialEntries={['/connexion']}>
        <App services={null} configProblem="secret_key" />
      </MemoryRouter>,
    );
    await h1('Configuration requise');
    expect(screen.getByText(/Une clé secrète a été fournie au client/)).toBeInTheDocument();
    expect(await axeViolations(view.container)).toEqual([]);
    view.unmount();
    render(
      <MemoryRouter initialEntries={['/design-system']}>
        <App services={null} configProblem="missing" />
      </MemoryRouter>,
    );
    await h1('Design System Stratéo');
  });
});
