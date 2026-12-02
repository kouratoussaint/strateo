import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard } from '../test/fakes';
import { renderApp } from '../test/render-app';

function setup({ admin }: { admin: boolean }) {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, 'business', { name: 'Maison Lysa' });
  ctx.auth.signInAs(account);
  if (admin) ctx.admin.admins.add(account.id);
  return ctx;
}

const navLinks = () =>
  within(screen.getByRole('navigation', { name: 'Navigation principale' }))
    .getAllByRole('link')
    .map((l) => l.textContent);

describe('administration (ADR-0038)', () => {
  it('compte non désigné : aucune entrée, accès réservé', async () => {
    const { services, admin } = setup({ admin: false });
    renderApp('/admin', services);
    expect(await screen.findByRole('heading', { level: 1, name: 'Accès réservé' })).toBeInTheDocument();
    expect(navLinks()).toEqual(['Accueil', 'Audits', 'Conseils', 'Outils', 'Profil']);
    expect(admin.calls).toEqual([]);
  });

  it('compte désigné : comptages, quotas, erreurs, versions et fonctions ; réglages validés', async () => {
    const { services, admin } = setup({ admin: true });
    const { container } = renderApp('/', services);
    await waitFor(() => expect(navLinks()).toEqual(['Accueil', 'Audits', 'Conseils', 'Outils', 'Administration', 'Profil']));
    // Barre inférieure du mobile : libellé court, pour tenir à six entrées sur 320 px (WCAG 1.4.10).
    const mobile = within(screen.getByRole('navigation', { name: 'Navigation principale mobile' }));
    expect(mobile.getAllByRole('link').map((l) => l.textContent)).toEqual(['Accueil', 'Audits', 'Conseils', 'Outils', 'Admin', 'Profil']);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigation principale' })).getByRole('link', { name: 'Administration' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Administration' })).toBeInTheDocument();
    await screen.findByRole('heading', { level: 2, name: 'Vue d’ensemble' });
    for (const h of ['Vue d’ensemble', 'Quotas de l’IA', 'Erreurs', 'Versions', 'Fonctions']) {
      expect(screen.getByRole('heading', { level: 2, name: h })).toBeInTheDocument();
    }
    expect(screen.getByText('3 nouveaux sur 30 jours')).toBeInTheDocument();
    expect(screen.getByText('Entreprises : 4 · Clients : 5')).toBeInTheDocument();
    expect(screen.getByText('Données réutilisées par le fournisseur')).toBeInTheDocument();
    expect(screen.getByText(/admin\.feature_flag/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);

    // Fonction : bascule immédiate, journalisée côté serveur.
    fireEvent.click(screen.getByRole('checkbox', { name: /Portail client invité/ }));
    await waitFor(() => expect(admin.calls).toContain('flag:client.portal:true'));
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Portail client invité/ })).toBeChecked());

    // Quota : entier de 0 à 100 000.
    const quota = screen.getByLabelText('Quota quotidien (gemini-flash)');
    fireEvent.change(quota, { target: { value: '-3' } });
    expect(screen.getByText('Entier de 0 à 100 000.')).toBeInTheDocument();
    const modelRow = quota.closest('li') as HTMLElement;
    expect(within(modelRow).getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    fireEvent.change(quota, { target: { value: '50' } });
    fireEvent.click(within(modelRow).getByRole('checkbox', { name: 'Activé' }));
    fireEvent.click(within(modelRow).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(admin.calls).toContain('model:gemini-flash:true:50'));

    // Versions : X.Y.Z, vide = non publiée.
    fireEvent.change(screen.getByLabelText('Android : version minimale'), { target: { value: '1.0' } });
    expect(screen.getByText('Format attendu : X.Y.Z (par exemple 1.0.0).')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enregistrer les versions' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Android : version minimale'), { target: { value: '1.0.0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les versions' }));
    expect(await screen.findByText('Versions enregistrées')).toBeInTheDocument();
    expect(admin.calls).toContain('versions:{"android_min":"1.0.0"}');
  });

  it('vue d’ensemble indisponible puis reprise ; refus du serveur signalé', async () => {
    const { services, admin } = setup({ admin: true });
    const original = admin.overview.bind(admin);
    let failures = 2;
    admin.overview = async () => {
      if (failures > 0) {
        failures -= 1;
        throw new (await import('../data/profiles')).DataError('network');
      }
      return original();
    };
    renderApp('/admin', services);
    expect(await screen.findByRole('heading', { level: 2, name: 'Vue d’ensemble indisponible' }, { timeout: 4000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Fonctions' })).toBeInTheDocument();

    admin.failNext = 'forbidden';
    fireEvent.click(screen.getByRole('checkbox', { name: /IA générative/ }));
    expect(await screen.findByText('Modification impossible')).toBeInTheDocument();
    expect(admin.flags.find((f) => f.key === 'ai.generative')?.enabled).toBe(false);
  });
});
