import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard } from '../test/fakes';
import { renderApp } from '../test/render-app';

const label = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\*)?$`);
const type = (text: string, value: string) => fireEvent.change(screen.getByLabelText(label(text)), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

function setNetwork(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

afterEach(() => vi.restoreAllMocks());

function setup() {
  const ctx = fakeServices();
  const user = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, user, 'business', { name: 'Maison Lysa' });
  ctx.auth.signInAs(user);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  return { ...ctx, ws };
}

async function analyse() {
  await screen.findByRole('heading', { level: 1, name: 'Nouvel audit' });
  type('Début de la période', '2026-11-01');
  type('Fin de la période', '2026-11-30');
  click('Continuer');
  await screen.findByRole('heading', { level: 2, name: 'Profil' });
  type('Nom affiché du profil', 'Maison Lysa');
  type('Bio ou description', 'Pagnes tissés à Ouagadougou. Commandez sur WhatsApp.');
  click('Vérifier');
  fireEvent.click(await screen.findByRole('checkbox', { name: /sources que j’ai le droit d’utiliser/ }));
  click('Analyser');
  await screen.findByText('Étape 4 sur 4');
}

describe('hors connexion', () => {
  it('audit enregistré sur l’appareil hors connexion, puis envoyé sans doublon au retour du réseau', async () => {
    const { services, ws, audits, outbox } = setup();
    const { container } = renderApp(`/espaces/${ws.id}/audits/nouveau`, services);
    setNetwork(false);
    expect(await screen.findByText('Vous êtes hors connexion')).toBeInTheDocument();
    await analyse();
    click('Enregistrer l’audit');
    expect(await screen.findByText('Audit enregistré sur cet appareil')).toBeInTheDocument();
    expect(audits.saveCalls).toHaveLength(0);
    expect(outbox.entries.size).toBe(1);
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(screen.getByRole('link', { name: 'Retour à l’espace' }));
    await screen.findByRole('heading', { level: 1, name: 'Maison Lysa' });
    const pending = await screen.findByText(/^Audit complet · réseau non précisé · 1 nov\. 2026 – 30 nov\. 2026$/);
    expect(within(pending.closest('li') as HTMLElement).getByText('En attente d’envoi')).toBeInTheDocument();

    setNetwork(true);
    await waitFor(() => expect(audits.saveCalls).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText('En attente d’envoi')).not.toBeInTheDocument());
    expect(outbox.entries.size).toBe(0);
    expect(await screen.findByRole('link', { name: /Audit complet/ })).toBeInTheDocument();
    expect(screen.queryByText('Vous êtes hors connexion')).not.toBeInTheDocument();
  });

  it('réseau perdu pendant l’envoi : audit gardé sur l’appareil plutôt qu’un échec', async () => {
    const { services, ws, audits, outbox } = setup();
    renderApp(`/espaces/${ws.id}/audits/nouveau`, services);
    await analyse();
    audits.failNext = 'network';
    click('Enregistrer l’audit');
    expect(await screen.findByText('Audit enregistré sur cet appareil')).toBeInTheDocument();
    expect(outbox.entries.size).toBe(1);
    expect(screen.queryByText('Enregistrement impossible')).not.toBeInTheDocument();
  });

  it('refus du serveur à l’envoi : signalé, nouvelle tentative ou abandon', async () => {
    const { services, ws, audits, outbox, workspaces } = setup();
    renderApp(`/espaces/${ws.id}/audits/nouveau`, services);
    setNetwork(false);
    await analyse();
    click('Enregistrer l’audit');
    await screen.findByText('Audit enregistré sur cet appareil');
    audits.failNext = 'forbidden';
    setNetwork(true);
    fireEvent.click(screen.getByRole('link', { name: 'Retour à l’espace' }));
    expect(await screen.findByText('Envoi refusé')).toBeInTheDocument();
    expect(screen.getByText('Le serveur a refusé cet audit')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(audits.saved.size).toBe(1));
    await waitFor(() => expect(outbox.entries.size).toBe(0));
    expect(workspaces.rows).toHaveLength(1);
  });

  it('audit refusé abandonné : retiré de l’appareil', async () => {
    const { services, ws, outbox } = setup();
    await outbox.put({
      id: 'refuse',
      userId: ws.ownerId,
      workspaceId: ws.id,
      kind: 'audit.save',
      payload: { id: 'refuse', workspace_id: ws.id } as never,
      label: 'Profil · Instagram · 1 nov. 2026 – 30 nov. 2026',
      createdAt: '2026-12-02T10:00:00Z',
      attempts: 1,
      status: 'failed',
      error: 'invalid',
    });
    renderApp(`/espaces/${ws.id}`, services);
    expect(await screen.findByText('Envoi refusé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abandonner cet audit' }));
    await waitFor(() => expect(screen.queryByText('Envoi refusé')).not.toBeInTheDocument());
    expect(outbox.entries.size).toBe(0);
  });
});
