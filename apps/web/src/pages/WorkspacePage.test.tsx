import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AccountMode } from '../data/profiles';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard, type FakeSpace } from '../test/fakes';
import { location, renderApp } from '../test/render-app';

const label = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\*)?$`);
const type = (text: string, value: string) => fireEvent.change(screen.getByLabelText(label(text)), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name });

function setup(mode: AccountMode = 'smm', space: Partial<FakeSpace> = {}) {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, mode, { name: 'Maison Lysa', ...space });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  return { ...ctx, account, ws };
}

describe('navigation selon le mode', () => {
  it('Social Media Manager : entrée Clients', async () => {
    const { services } = setup('smm');
    renderApp('/', services);
    await heading('Bonjour Awa');
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    await waitFor(() => expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Accueil', 'Clients', 'Audits', 'Conseils', 'Profil']));
  });

  it('entreprise : pas d’entrée Clients, fiche accessible depuis l’accueil', async () => {
    const { services, ws } = setup('business');
    renderApp('/', services);
    await heading('Bonjour Awa');
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Accueil', 'Audits', 'Conseils', 'Outils', 'Profil']);
    fireEvent.click(await screen.findByRole('link', { name: /Maison Lysa/ }));
    await heading('Maison Lysa');
    expect(location.current).toBe(`/espaces/${ws.id}`);
    expect(within(screen.getByRole('main')).getByRole('link', { name: /Accueil/ })).toHaveAttribute('href', '/');
  });
});

describe('portefeuille de clients', () => {
  it('liste, filtre et ajoute un client sans doublon', async () => {
    const { services, workspaces, ws } = setup('smm');
    workspaces.rows.push({ ...structuredClone(ws), id: 'ws-old', name: 'Ancien client', archived: true });
    const { container } = renderApp('/clients', services);
    await heading('Clients');
    expect(await screen.findByRole('heading', { level: 2, name: 'Maison Lysa' })).toBeInTheDocument();
    expect(screen.queryByText('Ancien client')).not.toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
    click('Archivés');
    expect(screen.getByRole('button', { name: 'Archivés' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('Ancien client')).toBeInTheDocument();
    click('Actifs');

    click('Ajouter un client');
    await screen.findByLabelText('Secteur d’activité');
    click('Ajouter le client');
    expect(await screen.findByText('Indiquez le nom du client.')).toBeInTheDocument();
    type('Nom du client', 'Maquis Le Baobab');
    fireEvent.click(screen.getByRole('radio', { name: /^Prospect/ }));
    workspaces.failNext = 'network';
    click('Ajouter le client');
    expect(await screen.findByRole('alert')).toHaveTextContent('réessayer sans risque de doublon');
    click('Ajouter le client');
    expect(await screen.findByRole('heading', { level: 2, name: 'Maquis Le Baobab' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Nouveau client' })).not.toBeInTheDocument();
    expect(workspaces.setupCalls).toHaveLength(2);
    expect(workspaces.setupCalls[0]?.id).toBe(workspaces.setupCalls[1]?.id);
    expect(workspaces.rows.filter((w) => w.name === 'Maquis Le Baobab')).toHaveLength(1);
  });
});

describe('fiche d’espace', () => {
  it('renomme et enregistre le profil d’activité avec contrôle des champs', async () => {
    const { services, ws } = setup('business');
    const { container } = renderApp(`/espaces/${ws.id}`, services);
    await heading('Maison Lysa');
    expect(await axeViolations(container)).toEqual([]);
    type('Nom', 'Maison Lysa SARL');
    click('Enregistrer le nom');
    await heading('Maison Lysa SARL');

    type('E-mail professionnel', 'pas-un-email');
    type('Téléphone professionnel', '70-ab');
    type('Site Web', 'lysa.bf');
    click('Enregistrer le profil');
    expect(await screen.findByText('Adresse e-mail invalide.')).toBeInTheDocument();
    expect(screen.getByText(/Numéro invalide/)).toBeInTheDocument();
    expect(screen.getByText('L’adresse doit commencer par https://.')).toBeInTheDocument();
    type('E-mail professionnel', 'contact@lysa.bf');
    type('Téléphone professionnel', '+226 70 00 00 00');
    type('Site Web', 'https://lysa.bf');
    type('Description de l’activité', 'Pagnes tissés et couture sur mesure.');
    click('Enregistrer le profil');
    expect(await screen.findByText('Profil d’activité enregistré')).toBeInTheDocument();
    expect(ws.details).toMatchObject({ contactEmail: 'contact@lysa.bf', website: 'https://lysa.bf', description: 'Pagnes tissés et couture sur mesure.' });
  });

  it('objectifs : ajout (cible vide = non chiffrée), état, suppression', async () => {
    const { services, ws } = setup('business');
    renderApp(`/espaces/${ws.id}`, services);
    await heading('Maison Lysa');
    expect(screen.getByText('Aucun objectif enregistré.')).toBeInTheDocument();
    click('Ajouter l’objectif');
    expect(await screen.findByText('Décrivez l’objectif.')).toBeInTheDocument();
    type('Objectif', 'Recevoir plus de commandes sur WhatsApp');
    type('Cible', '-3');
    click('Ajouter l’objectif');
    expect(await screen.findByText('Indiquez un nombre positif, ou laissez vide.')).toBeInTheDocument();
    type('Cible', '1 500,5');
    type('Indicateur', 'commandes par mois');
    type('Échéance', '2027-03-31');
    click('Ajouter l’objectif');
    expect(await screen.findByText('Recevoir plus de commandes sur WhatsApp')).toBeInTheDocument();
    expect(screen.getByText(/Indicateur : commandes par mois · Cible : 1\s500,5 · Échéance : 31 mars 2027/)).toBeInTheDocument();
    type('Objectif', 'Être reconnu à Bobo-Dioulasso');
    click('Ajouter l’objectif');
    expect(await screen.findByText(/Cible non chiffrée/)).toBeInTheDocument();
    expect(ws.objectives.map((o) => o.target)).toEqual([1500.5, null]);

    fireEvent.change(screen.getByLabelText(/État de l’objectif « Recevoir plus/), { target: { value: 'achieved' } });
    await waitFor(() => expect(ws.objectives[0]?.status).toBe('achieved'));
    click(/Supprimer l’objectif « Être reconnu/);
    await waitFor(() => expect(screen.queryByText('Être reconnu à Bobo-Dioulasso')).not.toBeInTheDocument());
  });

  it('profils sociaux : adresse contrôlée, nom déduit, doublon signalé, retrait', async () => {
    const { services, ws } = setup('business');
    renderApp(`/espaces/${ws.id}`, services);
    await heading('Maison Lysa');
    fireEvent.change(screen.getByLabelText('Réseau'), { target: { value: 'Instagram' } });
    type('Adresse du profil', 'https://facebook.com/lysa');
    click('Ajouter le profil');
    expect(await screen.findByText('Cette adresse n’appartient pas au réseau choisi.')).toBeInTheDocument();
    type('Adresse du profil', 'https://www.instagram.com/maison.lysa/?igsh=xyz');
    click('Ajouter le profil');
    const link = await screen.findByRole('link', { name: /https:\/\/www\.instagram\.com\/maison\.lysa/ });
    expect(link).toHaveAttribute('href', 'https://www.instagram.com/maison.lysa');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    expect(screen.getByText('Instagram · @maison.lysa')).toBeInTheDocument();
    type('Adresse du profil', 'https://instagram.com/maison.lysa');
    fireEvent.change(screen.getByLabelText('Réseau'), { target: { value: 'Instagram' } });
    type('Adresse du profil', 'https://www.instagram.com/maison.lysa');
    click('Ajouter le profil');
    expect(await screen.findByText('Cet élément existe déjà.')).toBeInTheDocument();
    click(/Retirer le profil Instagram/);
    await waitFor(() => expect(ws.socials).toHaveLength(0));
  });

  it('prospect : conversion en client, archivage en lecture seule puis réactivation', async () => {
    const { services, ws } = setup('smm', { type: 'prospect' });
    renderApp(`/espaces/${ws.id}`, services);
    await heading('Maison Lysa');
    expect(within(screen.getByRole('main')).getByRole('link', { name: /Clients/ })).toHaveAttribute('href', '/clients');
    click('Convertir en client');
    expect(await screen.findByText('Prospect converti en client')).toBeInTheDocument();
    expect(ws.type).toBe('client');
    expect(screen.queryByRole('button', { name: 'Convertir en client' })).not.toBeInTheDocument();

    click('Archiver');
    expect(await screen.findByText('Espace archivé')).toBeInTheDocument();
    expect(screen.getByLabelText('Nom')).toBeDisabled();
    expect(screen.getByLabelText('E-mail professionnel')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Ajouter l’objectif' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter le profil' })).not.toBeInTheDocument();
    click('Réactiver');
    await waitFor(() => expect(screen.queryByText('Espace archivé')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Nom')).toBeEnabled();
  });

  it('espace inconnu ou d’un autre compte : introuvable', async () => {
    const { services } = setup('business');
    renderApp('/espaces/inconnu', services);
    await heading('Espace indisponible');
    expect(screen.getByText('Élément introuvable.')).toBeInTheDocument();
  });
});
