import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard, type FakeSpace } from '../test/fakes';
import { location, renderApp } from '../test/render-app';

const label = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\*)?$`);
const type = (text: string, value: string) => fireEvent.change(screen.getByLabelText(label(text)), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name });

function setup(space: Partial<FakeSpace> = {}) {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, 'business', { name: 'Maison Lysa', ...space });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  return { ...ctx, ws };
}

async function fillAndAnalyse() {
  type('Début de la période', '2026-11-01');
  type('Fin de la période', '2026-11-30');
  click('Continuer');
  await screen.findByRole('heading', { level: 2, name: 'Profil' });
  type('Nom affiché du profil', 'Maison Lysa');
  type('Bio ou description', 'Pagnes tissés à Ouagadougou. Commandez sur WhatsApp.');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Coordonnées visibles : absent du profil' }));
  fireEvent.change(screen.getByLabelText('Photo de profil'), { target: { value: 'yes' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'J’ai les statistiques du compte' }));
  type('Abonnés au début', '1 000');
  type('Abonnés à la fin', '1 250');
  type('Interactions totales', '320');
  click('Vérifier');
  await screen.findByRole('heading', { level: 2, name: 'Vérification' });
}

describe('nouvel audit', () => {
  it('saisie, vérification, analyse sur l’appareil, enregistrement puis résultat', async () => {
    const { services, ws, audits } = setup();
    const { container } = renderApp(`/espaces/${ws.id}`, services);
    await heading('Maison Lysa');
    expect(await screen.findByText('Aucun audit pour cet espace.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Nouvel audit' }));
    await heading('Nouvel audit');
    expect(screen.getByText('Étape 1 sur 4')).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);

    await fillAndAnalyse();
    click('Analyser');
    expect(await screen.findByText('Confirmez que les données proviennent de sources autorisées.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /sources que j’ai le droit d’utiliser/ }));
    click('Analyser');

    expect(await screen.findByText('Étape 4 sur 4')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Résultat de l’analyse' })).toBeInTheDocument();
    expect(screen.getByText(/critère\(s\) noté\(s\)/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);

    // Erreur du serveur (le réseau perdu est traité par la file d'attente, voir offline.test.tsx).
    audits.failNext = 'unknown';
    click('Enregistrer l’audit');
    expect(await screen.findByText(/réessayer sans risque de doublon/)).toBeInTheDocument();
    click('Enregistrer l’audit');
    await heading('Audit complet');
    expect(audits.saveCalls).toHaveLength(2);
    expect(audits.saveCalls[0]?.id).toBe(audits.saveCalls[1]?.id);
    expect(audits.saved.size).toBe(1);
    expect(location.current).toBe(`/audits/${audits.saveCalls[0]?.id as string}`);

    const saved = audits.saveCalls[0];
    expect(saved).toMatchObject({ workspace_id: ws.id, type: 'full', period_start: '2026-11-01', period_end: '2026-11-30' });
    expect(screen.getByRole('heading', { level: 2, name: 'Stratéo Score' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /^Recommandations/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Critères analysés' })).toBeInTheDocument();
    expect(screen.getAllByText('N/D').length).toBeGreaterThan(0);
    expect(screen.getByText(/Profil .* relevé le .* \(saisie\)/)).toBeInTheDocument();
    expect(screen.getByText(/sans intelligence artificielle/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: /Maison Lysa/ }));
    await heading('Maison Lysa');
    const list = await screen.findByRole('link', { name: /Audit complet · Instagram|Audit complet · réseau non précisé/ });
    expect(list).toHaveAttribute('href', `/audits/${saved?.id as string}`);
  });

  it('revenir modifier les données conserve la saisie', async () => {
    const { services, ws } = setup();
    renderApp(`/espaces/${ws.id}/audits/nouveau`, services);
    await heading('Nouvel audit');
    await fillAndAnalyse();
    fireEvent.click(screen.getByRole('checkbox', { name: /sources que j’ai le droit d’utiliser/ }));
    click('Analyser');
    await screen.findByText('Étape 4 sur 4');
    click('Modifier les données');
    expect(await screen.findByText('Étape 2 sur 4')).toBeInTheDocument();
    expect(screen.getByLabelText('Nom affiché du profil')).toHaveValue('Maison Lysa');
    expect(screen.getByLabelText('Abonnés à la fin')).toHaveValue('1 250');
  });

  it('nombres invalides et dates hors période signalés avant l’analyse', async () => {
    const { services, ws, audits } = setup();
    renderApp(`/espaces/${ws.id}/audits/nouveau`, services);
    await heading('Nouvel audit');
    click('Continuer');
    await screen.findByRole('heading', { level: 2, name: 'Profil' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'J’ai les statistiques du compte' }));
    type('Portée (comptes touchés)', 'beaucoup');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Je saisis des publications' }));
    click('Ajouter une publication');
    type('Date (publication 1)', '2020-01-01');
    click('Vérifier');
    fireEvent.click(await screen.findByRole('checkbox', { name: /sources que j’ai le droit d’utiliser/ }));
    click('Analyser');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Nombre entier ou décimal positif attendu.');
    expect(alert).toHaveTextContent('Publication 1 : la date est hors de la période.');
    expect(audits.saveCalls).toHaveLength(0);
  });

  it('espace archivé : pas d’audit possible', async () => {
    const { services, ws } = setup({ archived: true });
    renderApp(`/espaces/${ws.id}`, services);
    await heading('Maison Lysa');
    expect(screen.queryByRole('link', { name: 'Nouvel audit' })).not.toBeInTheDocument();
    renderApp(`/espaces/${ws.id}/audits/nouveau`, services);
    await waitFor(() => expect(screen.getAllByText('Réactivez l’espace pour réaliser un audit.').length).toBeGreaterThan(0));
  });

  it('audit inconnu : indisponible', async () => {
    const { services } = setup();
    renderApp('/audits/inconnu', services);
    await heading('Audit indisponible');
  });
});
