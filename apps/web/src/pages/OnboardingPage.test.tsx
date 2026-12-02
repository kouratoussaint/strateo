import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DataError } from '../data/profiles';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard } from '../test/fakes';
import { location, renderApp } from '../test/render-app';

const label = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\*)?$`);
const type = (text: string, value: string) => fireEvent.change(screen.getByLabelText(label(text)), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name });

function newUser() {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  ctx.auth.signInAs(account);
  return { ...ctx, account };
}

describe('premier accueil', () => {
  it('oriente un nouveau compte vers le choix du mode', async () => {
    const { services } = newUser();
    const { container } = renderApp('/', services);
    await heading('Bienvenue Awa');
    expect(location.current).toBe('/bienvenue');
    expect(screen.getByText('Étape 1 sur 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuer' })).toBeDisabled();
    expect(screen.getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual([
      expect.stringContaining('Entreprise'),
      expect.stringContaining('Créateur de contenu'),
      expect.stringContaining('Social Media Manager'),
      expect.stringContaining('Agence'),
    ]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('entreprise : crée l’espace puis ouvre l’accueil', async () => {
    const { services, workspaces, profiles, account } = newUser();
    const { container } = renderApp('/', services);
    await heading('Bienvenue Awa');
    fireEvent.click(screen.getByRole('radio', { name: /^Entreprise/ }));
    click('Continuer');
    await heading('Votre espace');
    await screen.findByLabelText('Secteur d’activité');
    expect(screen.getByText('Étape 2 sur 2')).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
    type('Nom de l’activité', '  Boutique Awa  ');
    fireEvent.change(screen.getByLabelText('Secteur d’activité'), { target: { value: 'mode' } });
    fireEvent.change(screen.getByLabelText('Pays'), { target: { value: 'SN' } });
    expect(screen.getByLabelText('Fuseau horaire')).toHaveValue('Africa/Dakar');
    type('Ville', 'Dakar');
    click('Créer mon espace');
    await heading('Bonjour Awa');
    expect(workspaces.setupCalls).toHaveLength(1);
    expect(workspaces.setupCalls[0]).toMatchObject({
      name: 'Boutique Awa',
      type: 'business',
      sectorId: 'mode',
      country: 'SN',
      city: 'Dakar',
      timezone: 'Africa/Dakar',
    });
    expect(workspaces.setupCalls[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(profiles.rows.get(account.id)?.accountMode).toBe('business');
    const section = screen.getByRole('region', { name: 'Mon espace' });
    expect(await within(section).findByText('Boutique Awa')).toBeInTheDocument();
    expect(within(section).getByText('Entreprise')).toBeInTheDocument();
    expect(await within(section).findByText('Mode et habillement')).toBeInTheDocument();
    expect(within(section).getByText('Dakar, Sénégal')).toBeInTheDocument();
  });

  it('Social Media Manager : premier client ou prospect', async () => {
    const { services, workspaces } = newUser();
    renderApp('/', services);
    await heading('Bienvenue Awa');
    fireEvent.click(screen.getByRole('radio', { name: /^Social Media Manager/ }));
    click('Continuer');
    await heading('Votre premier client');
    await screen.findByLabelText('Secteur d’activité');
    type('Nom du client', 'Maquis Le Baobab');
    fireEvent.click(screen.getByRole('radio', { name: /Prospect/ }));
    click('Ajouter le client');
    await heading('Bonjour Awa');
    expect(workspaces.setupCalls[0]).toMatchObject({ type: 'prospect', name: 'Maquis Le Baobab', country: 'BF', timezone: 'Africa/Ouagadougou' });
    const section = screen.getByRole('region', { name: 'Mes clients' });
    expect(await within(section).findByText('Prospect')).toBeInTheDocument();
  });

  it('valide le nom avant tout appel et permet de revenir au choix du mode', async () => {
    const { services, workspaces } = newUser();
    renderApp('/', services);
    await heading('Bienvenue Awa');
    fireEvent.click(screen.getByRole('radio', { name: /^Créateur de contenu/ }));
    click('Continuer');
    await heading('Votre espace');
    await screen.findByLabelText('Secteur d’activité');
    click('Créer mon espace');
    expect(await screen.findByText('Indiquez le nom de votre activité.')).toBeInTheDocument();
    expect(workspaces.setupCalls).toHaveLength(0);
    click('Retour');
    await heading('Bienvenue Awa');
    expect(screen.getByRole('radio', { name: /^Créateur de contenu/ })).toBeChecked();
  });

  it('après un échec, une nouvelle tentative réutilise le même identifiant (pas de doublon)', async () => {
    const { services, workspaces } = newUser();
    renderApp('/', services);
    await heading('Bienvenue Awa');
    fireEvent.click(screen.getByRole('radio', { name: /^Entreprise/ }));
    click('Continuer');
    await heading('Votre espace');
    await screen.findByLabelText('Secteur d’activité');
    type('Nom de l’activité', 'Boutique Awa');
    workspaces.failNext = 'network';
    click('Créer mon espace');
    expect(await screen.findByRole('alert')).toHaveTextContent('réessayer sans risque de doublon');
    click('Créer mon espace');
    await heading('Bonjour Awa');
    expect(workspaces.setupCalls).toHaveLength(2);
    expect(workspaces.setupCalls[0]?.id).toBe(workspaces.setupCalls[1]?.id);
    expect(workspaces.rows).toHaveLength(1);
  });

  it('secteurs indisponibles : erreur et reprise', async () => {
    const { services, workspaces } = newUser();
    // Deux échecs : la tentative automatique unique échoue aussi, l'erreur est alors affichée.
    vi.spyOn(workspaces, 'sectors')
      .mockRejectedValueOnce(new DataError('network'))
      .mockRejectedValueOnce(new DataError('network'));
    renderApp('/', services);
    await heading('Bienvenue Awa');
    fireEvent.click(screen.getByRole('radio', { name: /^Entreprise/ }));
    click('Continuer');
    expect(await screen.findByText('Secteurs indisponibles', {}, { timeout: 4000 })).toBeInTheDocument();
    click('Réessayer');
    expect(await screen.findByLabelText('Secteur d’activité')).toBeInTheDocument();
  });

  it('un compte déjà configuré ne revoit pas l’accueil et voit son mode dans le profil', async () => {
    const ctx = fakeServices();
    const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
    onboard(ctx, account, 'smm');
    ctx.auth.signInAs(account);
    renderApp('/bienvenue', ctx.services);
    await heading('Bonjour Awa');
    await waitFor(() => expect(location.current).toBe('/'));
    fireEvent.click(screen.getByRole('link', { name: 'Profil et paramètres' }));
    await heading('Profil');
    expect(await screen.findByText('Social Media Manager')).toBeInTheDocument();
  });

  it('permet de se déconnecter pendant l’accueil', async () => {
    const { services, auth } = newUser();
    renderApp('/', services);
    await heading('Bienvenue Awa');
    click('Se déconnecter');
    await heading('Connexion');
    expect(auth.user).toBeNull();
  });
});
