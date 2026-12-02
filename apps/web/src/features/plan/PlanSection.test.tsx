import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeServices, onboard } from '../../test/fakes';
import { renderApp } from '../../test/render-app';

const RECS = [
  { criterion_id: 'P01', rule_id: 'R1', observation: 'Bio sans appel à l’action', action: 'Ajouter un lien WhatsApp à la bio', priority: 80, priority_level: 'high', effort: 'low', kpi: 'Clics sur le lien' },
  { criterion_id: 'P02', rule_id: 'R2', observation: 'Photo de profil absente', action: 'Ajouter le logo en photo de profil', priority: 95, priority_level: 'very_high', effort: 'low', kpi: null },
  { criterion_id: 'P03', rule_id: 'R3', observation: 'Hashtags peu ciblés', action: 'Choisir trois hashtags du secteur', priority: 30, priority_level: 'low', effort: 'low', kpi: null },
];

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

const planCard = async () => {
  const h = await screen.findByRole('heading', { level: 2, name: 'Plan d’action' });
  const card = h.parentElement;
  if (!card) throw new Error('carte absente');
  return card;
};

describe('plan d’action depuis un audit', () => {
  it('création idempotente, recommandations retenues, suivi des tâches et progression', async () => {
    const { services, plans } = setup();
    const { container } = renderApp('/audits/audit-1', services);
    const card = await planCard();
    const boxes = await within(card).findAllByRole('checkbox');
    expect(boxes).toHaveLength(3);
    // Pré-cochées : priorités hautes et très hautes seulement (ADR-0054).
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([true, true, false]);
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(within(card).getByRole('checkbox', { name: /Photo de profil absente/ }));
    expect(within(card).getByRole('button', { name: 'Créer le plan (1 tâche)' })).toBeEnabled();
    fireEvent.click(within(card).getByRole('checkbox', { name: /Bio sans appel/ }));
    expect(within(card).getByRole('button', { name: 'Créer le plan (0 tâche)' })).toBeDisabled();
    fireEvent.click(within(card).getByRole('checkbox', { name: /Bio sans appel/ }));
    fireEvent.click(within(card).getByRole('checkbox', { name: /Photo de profil absente/ }));

    // Erreur passagère du serveur (le réseau perdu met le plan en attente : voir plan-offline.test.tsx).
    plans.failNext = 'unknown';
    fireEvent.click(within(card).getByRole('button', { name: 'Créer le plan (2 tâches)' }));
    expect(await within(card).findByText(/réessayer sans risque de doublon/)).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'Créer le plan (2 tâches)' }));

    expect(await within(card).findByText(/0 tâche terminée sur 2/)).toBeInTheDocument();
    expect(plans.createCalls).toHaveLength(2);
    expect(plans.createCalls[0]).toEqual(plans.createCalls[1]);
    expect(plans.plans.size).toBe(1);
    expect(await screen.findAllByText('Retenue dans le plan')).toHaveLength(2);

    const items = within(card).getAllByRole('listitem');
    expect(within(items[0] as HTMLElement).getByText('Photo de profil absente')).toBeInTheDocument();
    expect(within(items[0] as HTMLElement).getByText(/Échéance : /)).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText(/Indicateur de suivi : Clics sur le lien/)).toBeInTheDocument();

    fireEvent.change(within(card).getByLabelText(/État de la tâche « Photo de profil absente »/), { target: { value: 'done' } });
    expect(await within(card).findByText(/1 tâche terminée sur 2/)).toBeInTheDocument();
    expect(within(card).getByRole('progressbar', { name: 'Avancement du plan' })).toHaveAttribute('aria-valuenow', '1');
    fireEvent.change(within(card).getByLabelText(/État de la tâche « Bio sans appel/), { target: { value: 'cancelled' } });
    expect(await within(card).findByText(/1 tâche terminée sur 1/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('un refus du serveur annule le changement d’état affiché', async () => {
    const { services, plans, ws } = setup();
    await plans.create({
      id: 'plan-1',
      workspaceId: ws.id,
      auditId: 'audit-1',
      title: 'Plan d’action sur 30 jours',
      horizonDays: 30,
      tasks: [{ id: 't1', recommendationId: null, title: 'Publier trois fois par semaine', description: null, priorityLevel: 'medium', dueAt: '2026-12-23T12:00:00Z' }],
    });
    renderApp('/audits/audit-1', services);
    const card = await planCard();
    const select = await within(card).findByLabelText(/État de la tâche/);
    plans.failStatusNext = 'forbidden';
    fireEvent.change(select, { target: { value: 'done' } });
    expect(await within(card).findByText('Modification impossible')).toBeInTheDocument();
    await waitFor(() => expect((within(card).getByLabelText(/État de la tâche/) as HTMLSelectElement).value).toBe('todo'));
    expect(within(card).getByText(/0 tâche terminée sur 1/)).toBeInTheDocument();
  });

  it('espace archivé : plan en lecture seule', async () => {
    const { services, workspaces, ws } = setup();
    const row = workspaces.rows.find((w) => w.id === ws.id);
    if (row) row.archived = true;
    renderApp('/audits/audit-1', services);
    const card = await planCard();
    expect(await within(card).findByText('Aucun plan d’action pour cet audit.')).toBeInTheDocument();
    expect(within(card).queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
