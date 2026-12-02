import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ActionTask } from '../data/plans';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard } from '../test/fakes';
import { location, renderApp } from '../test/render-app';

const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name });
const DAY = 24 * 60 * 60 * 1000;
const noonIn = (days: number) => `${new Date(Date.now() + days * DAY).toISOString().slice(0, 10)}T12:00:00Z`;

const task = (id: string, dueAt: string | null, status: ActionTask['status'] = 'todo'): ActionTask => ({
  id,
  recommendationId: null,
  title: `Tâche ${id}`,
  description: null,
  status,
  priorityLevel: 'high',
  dueAt,
  completedAt: status === 'done' ? noonIn(-1) : null,
  version: 1,
});

const rec = (observation: string, priority_level: string, priority: number) => ({
  criterion_id: 'PROFILE_001',
  rule_id: 'R',
  observation,
  action: `Action : ${observation}`,
  priority,
  priority_level,
  effort: 'low',
  kpi: null,
});

function setup() {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, 'smm', { name: 'Boutique Awa' });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  return { ...ctx, ws };
}

/** Trois clients : un audit publié partiel avec plan, un audit sans score, un client sans audit, plus un archivé. */
function active() {
  const ctx = setup();
  ctx.workspaces.rows.push({ ...ctx.ws, id: 'ws-baobab', name: 'Maquis Le Baobab' });
  ctx.workspaces.rows.push({ ...ctx.ws, id: 'ws-neuf', name: 'Nouveau client' });
  ctx.workspaces.rows.push({ ...ctx.ws, id: 'ws-ancien', name: 'Ancien client', archived: true });
  ctx.audits.seed(
    'baobab',
    'ws-baobab',
    [rec('Photo de profil absente', 'very_high', 95), rec('Bio sans appel à l’action', 'high', 80), rec('Pas de prix', 'low', 10)],
    {
      type: 'full',
      completed_at: '2026-12-02T09:00:00Z',
      score: { status: 'partial', global_score: 61.25, coverage: 72, weights_source: 'default', engine_version: 'test' },
    },
  );
  ctx.audits.seed('awa', ctx.ws.id, [rec('Publications irrégulières', 'high', 70), rec('Couleurs hors charte', 'very_high', 90)], {
    completed_at: '2026-12-01T09:00:00Z',
  });
  ctx.audits.seed('ancien', 'ws-ancien', [rec('Conseil d’un client archivé', 'very_high', 100)]);
  // Conseil déjà retenu dans un plan : il n'est plus « à traiter ».
  ctx.audits.accepted.add('awa-r1');
  ctx.plans.plans.set('plan-baobab', {
    id: 'plan-baobab',
    workspaceId: 'ws-baobab',
    auditId: 'baobab',
    title: 'Plan',
    horizonDays: 30,
    tasks: [task('demain', noonIn(1)), task('retard', noonIn(-3), 'in_progress'), task('faite', noonIn(-5), 'done'), task('libre', null)],
  });
  ctx.plans.plans.set('plan-ancien', {
    id: 'plan-ancien',
    workspaceId: 'ws-ancien',
    auditId: 'ancien',
    title: 'Plan',
    horizonDays: 30,
    tasks: [task('archivee', noonIn(0))],
  });
  return ctx;
}

const section = (name: string) => screen.getByRole('region', { name });
const linksIn = (name: string) =>
  within(section(name))
    .getAllByRole('link')
    .map((l) => l.textContent ?? '');

describe('accueil actif (phase 10)', () => {
  it('tâches à échéance, conseils prioritaires et dernier audit de chaque espace ; accessible', async () => {
    const { services } = active();
    const { container } = renderApp('/', services);
    await heading('Bonjour Awa');
    await waitFor(() => expect(screen.getByRole('region', { name: 'À faire' })).toBeInTheDocument());
    const tasks = linksIn('À faire');
    expect(tasks).toHaveLength(3);
    expect(tasks[0]).toMatch(/^Tâche retardMaquis Le Baobab · En retard : échéance du .+ · En cours$/);
    expect(tasks[1]).toMatch(/^Tâche demainMaquis Le Baobab · Échéance le /);
    expect(tasks[2]).toBe('Tâche libreMaquis Le Baobab · Sans échéance');

    await waitFor(() => expect(screen.getByRole('region', { name: 'Conseils prioritaires' })).toBeInTheDocument());
    expect(linksIn('Conseils prioritaires')).toEqual([
      'Priorité très hautePhoto de profil absenteMaquis Le Baobab',
      'Priorité hauteBio sans appel à l’actionMaquis Le Baobab',
      'Priorité hautePublications irrégulièresBoutique Awa',
      'Voir tous les conseils',
    ]);
    expect(screen.queryByText('Couleurs hors charte')).not.toBeInTheDocument();
    expect(screen.queryByText(/client archivé/)).not.toBeInTheDocument();

    const cards = within(section('Mes clients')).getAllByRole('link');
    const card = (name: string) => cards.find((c) => c.textContent?.includes(name))?.textContent ?? '';
    expect(card('Maquis Le Baobab')).toContain('Dernier audit : 61,3 / 100 (partiel) · Audit complet du 2 déc. 2026');
    expect(card('Boutique Awa')).toContain('Dernier audit : score non publié · Profil du 1 déc. 2026');
    expect(card('Nouveau client')).toContain('Aucun audit terminé');
    expect(card('Ancien client')).not.toContain('Dernier audit');
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(within(section('À faire')).getAllByRole('link')[0] as HTMLElement);
    await heading('Audit complet');
    expect(location.current).toBe('/audits/baobab');
  });

  it('au-delà de cinq tâches : renvoi aux plans d’action', async () => {
    const { services, plans } = active();
    const plan = plans.plans.get('plan-baobab');
    if (!plan) throw new Error('plan absent');
    plans.plans.set('plan-baobab', { ...plan, tasks: [1, 2, 3, 4, 5, 6].map((d) => task(`j${d}`, noonIn(d))) });
    renderApp('/', services);
    await waitFor(() => expect(linksIn('À faire')).toHaveLength(5));
    expect(screen.getByText('Les autres tâches sont dans les plans d’action de vos audits.')).toBeInTheDocument();
  });

  it('tâches indisponibles : le reste de l’accueil s’affiche, reprise possible', async () => {
    const { services, plans } = active();
    // Deux échecs : la tentative automatique unique échoue aussi.
    plans.failOpenTasks = 2;
    renderApp('/', services);
    expect(await screen.findByText('Tâches indisponibles', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Mes clients' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(linksIn('À faire')).toHaveLength(3));
  });

  it('compte qui démarre : ni tâches ni conseils, aucun chiffre', async () => {
    const { services } = setup();
    renderApp('/', services);
    await heading('Bonjour Awa');
    expect(await screen.findByText('Aucun audit terminé')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'À faire' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Conseils prioritaires' })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d+\s*\/\s*100|%/);
  });
});
