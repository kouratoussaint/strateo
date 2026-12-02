import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeServices, onboard } from '../../test/fakes';
import { renderApp } from '../../test/render-app';

const RECS = [
  { criterion_id: 'P01', rule_id: 'R1', observation: 'Bio sans appel à l’action', action: 'Ajouter un lien WhatsApp à la bio', priority: 80, priority_level: 'high', effort: 'low', kpi: null },
  { criterion_id: 'P02', rule_id: 'R2', observation: 'Photo de profil absente', action: 'Ajouter le logo en photo de profil', priority: 95, priority_level: 'very_high', effort: 'low', kpi: null },
];

function setNetwork(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

afterEach(() => vi.restoreAllMocks());

function setup() {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, 'business', { name: 'Maison Lysa' });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  ctx.audits.seed('audit-1', ws.id, RECS);
  return { ...ctx, ws };
}

async function withPlan(ctx: ReturnType<typeof setup>) {
  await ctx.plans.create({
    id: 'plan-1',
    workspaceId: ctx.ws.id,
    auditId: 'audit-1',
    title: 'Plan d’action sur 30 jours',
    horizonDays: 30,
    tasks: [
      { id: 't1', recommendationId: null, title: 'Publier trois fois par semaine', description: null, priorityLevel: 'medium', dueAt: '2026-12-23T12:00:00Z' },
    ],
  });
}

const planCard = async () => {
  const h = await screen.findByRole('heading', { level: 2, name: 'Plan d’action' });
  const card = h.parentElement;
  if (!card) throw new Error('carte absente');
  return card;
};

const select = (card: HTMLElement) => within(card).getByLabelText(/État de la tâche « Publier/) as HTMLSelectElement;

describe('plan d’action hors connexion', () => {
  it('plan créé hors connexion puis tâche cochée : envoyés dans l’ordre au retour du réseau, sans doublon', async () => {
    const { services, plans, outbox } = setup();
    const { container } = renderApp('/audits/audit-1', services);
    const card = await planCard();
    await within(card).findAllByRole('checkbox');
    setNetwork(false);
    fireEvent.click(within(card).getByRole('button', { name: 'Créer le plan (2 tâches)' }));
    expect(await within(card).findByText('Plan enregistré sur cet appareil')).toBeInTheDocument();
    expect(within(card).getByText(/0 tâche terminée sur 2/)).toBeInTheDocument();
    expect(plans.createCalls).toHaveLength(0);

    fireEvent.change(within(card).getByLabelText(/État de la tâche « Photo de profil absente »/), { target: { value: 'done' } });
    expect(await within(card).findByText(/1 tâche terminée sur 2/)).toBeInTheDocument();
    expect(within(card).getByText('En attente d’envoi')).toBeInTheDocument();
    expect(outbox.entries.size).toBe(2);
    expect(plans.statusCalls).toHaveLength(0);
    expect(await axeViolations(container)).toEqual([]);

    setNetwork(true);
    await waitFor(() => expect(outbox.entries.size).toBe(0));
    expect(plans.createCalls).toHaveLength(1);
    expect(plans.statusCalls).toEqual([expect.objectContaining({ status: 'done', expectedVersion: 1 })]);
    await waitFor(() => expect(within(card).queryByText('Plan enregistré sur cet appareil')).not.toBeInTheDocument());
    expect(await within(card).findByText(/1 tâche terminée sur 2/)).toBeInTheDocument();
    expect(within(card).queryByText('En attente d’envoi')).not.toBeInTheDocument();
    const task = [...plans.plans.values()][0]?.tasks.find((t) => t.title === 'Photo de profil absente');
    expect(task).toMatchObject({ status: 'done', version: 2 });
  });

  it('un seul changement en attente par tâche ; revenir à l’état du serveur annule l’attente', async () => {
    const ctx = setup();
    await withPlan(ctx);
    renderApp('/audits/audit-1', ctx.services);
    const card = await planCard();
    await within(card).findByLabelText(/État de la tâche/);
    setNetwork(false);
    fireEvent.change(select(card), { target: { value: 'in_progress' } });
    await within(card).findByText('En attente d’envoi');
    fireEvent.change(select(card), { target: { value: 'done' } });
    await waitFor(() => expect(select(card).value).toBe('done'));
    expect(ctx.outbox.entries.size).toBe(1);
    expect([...ctx.outbox.entries.values()][0]).toMatchObject({ kind: 'task.status', payload: { status: 'done', expectedVersion: 1 } });
    fireEvent.change(select(card), { target: { value: 'todo' } });
    await waitFor(() => expect(ctx.outbox.entries.size).toBe(0));
    expect(within(card).queryByText('En attente d’envoi')).not.toBeInTheDocument();
    expect(ctx.plans.statusCalls).toHaveLength(0);
  });

  it('tâche modifiée ailleurs pendant l’absence de réseau : conflit signalé, puis choix appliqué sur la version actuelle', async () => {
    const ctx = setup();
    await withPlan(ctx);
    const { container } = renderApp('/audits/audit-1', ctx.services);
    const card = await planCard();
    await within(card).findByLabelText(/État de la tâche/);
    setNetwork(false);
    fireEvent.change(select(card), { target: { value: 'done' } });
    await within(card).findByText('En attente d’envoi');
    ctx.plans.changeElsewhere('t1', 'cancelled');

    setNetwork(true);
    expect(await within(card).findByText('Modifiée ailleurs entre-temps')).toBeInTheDocument();
    expect(within(card).getByText(/État actuel : Abandonnée\. Votre choix fait sur cet appareil : Terminée\./)).toBeInTheDocument();
    expect([...ctx.plans.plans.values()][0]?.tasks[0]?.status).toBe('cancelled');
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(within(card).getByRole('button', { name: 'Appliquer mon choix' }));
    await waitFor(() => expect(ctx.outbox.entries.size).toBe(0));
    expect([...ctx.plans.plans.values()][0]?.tasks[0]).toMatchObject({ status: 'done', version: 3 });
    expect(ctx.plans.statusCalls.at(-1)).toMatchObject({ status: 'done', expectedVersion: 2 });
    await waitFor(() => expect(within(card).queryByText('Modifiée ailleurs entre-temps')).not.toBeInTheDocument());
    expect(within(card).getByText(/1 tâche terminée sur 1/)).toBeInTheDocument();
  });

  it('conflit : garder l’état actuel abandonne le changement fait sur l’appareil', async () => {
    const ctx = setup();
    await withPlan(ctx);
    renderApp('/audits/audit-1', ctx.services);
    const card = await planCard();
    await within(card).findByLabelText(/État de la tâche/);
    setNetwork(false);
    fireEvent.change(select(card), { target: { value: 'done' } });
    await within(card).findByText('En attente d’envoi');
    ctx.plans.changeElsewhere('t1', 'in_progress');
    setNetwork(true);
    fireEvent.click(await within(card).findByRole('button', { name: 'Garder l’état actuel' }));
    await waitFor(() => expect(ctx.outbox.entries.size).toBe(0));
    await waitFor(() => expect(select(card).value).toBe('in_progress'));
    expect([...ctx.plans.plans.values()][0]?.tasks[0]?.status).toBe('in_progress');
  });

  it('en ligne : une tâche modifiée entre-temps n’est pas écrasée, la version à jour est affichée', async () => {
    const ctx = setup();
    await withPlan(ctx);
    renderApp('/audits/audit-1', ctx.services);
    const card = await planCard();
    await within(card).findByLabelText(/État de la tâche/);
    ctx.plans.changeElsewhere('t1', 'in_progress');
    fireEvent.change(select(card), { target: { value: 'done' } });
    expect(await within(card).findByText('Tâche modifiée entre-temps')).toBeInTheDocument();
    await waitFor(() => expect(select(card).value).toBe('in_progress'));
    expect([...ctx.plans.plans.values()][0]?.tasks[0]?.status).toBe('in_progress');
    expect(ctx.outbox.entries.size).toBe(0);
  });

  it('plan refusé par le serveur : abandon du plan et de ses changements', async () => {
    const { services, plans, outbox } = setup();
    renderApp('/audits/audit-1', services);
    const card = await planCard();
    await within(card).findAllByRole('checkbox');
    setNetwork(false);
    fireEvent.click(within(card).getByRole('button', { name: 'Créer le plan (2 tâches)' }));
    await within(card).findByText('Plan enregistré sur cet appareil');
    fireEvent.change(within(card).getByLabelText(/État de la tâche « Photo de profil absente »/), { target: { value: 'done' } });
    await within(card).findByText('En attente d’envoi');
    plans.failNext = 'forbidden';
    setNetwork(true);
    expect(await within(card).findByText('Envoi du plan refusé')).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'Abandonner ce plan' }));
    await waitFor(() => expect(outbox.entries.size).toBe(0));
    expect(await within(card).findByRole('button', { name: 'Créer le plan (2 tâches)' })).toBeInTheDocument();
    expect(plans.plans.size).toBe(0);
  });
});
