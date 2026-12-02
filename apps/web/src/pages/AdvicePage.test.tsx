import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard } from '../test/fakes';
import { location, renderApp } from '../test/render-app';

const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name });

const rec = (observation: string, priority_level: string, priority: number, effort: string, extra: Record<string, unknown> = {}) => ({
  criterion_id: 'PROFILE_001',
  rule_id: 'R',
  observation,
  action: `Action : ${observation}`,
  priority,
  priority_level,
  effort,
  kpi: null,
  ...extra,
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

/** Deux clients actifs (un ancien et un nouvel audit chacun pour le premier) et un client archivé. */
function withAdvice() {
  const ctx = setup();
  ctx.workspaces.rows.push({ ...ctx.ws, id: 'ws-baobab', name: 'Maquis Le Baobab' });
  ctx.workspaces.rows.push({ ...ctx.ws, id: 'ws-ancien', name: 'Ancien client', archived: true });
  ctx.audits.seed('awa-oct', ctx.ws.id, [rec('Conseil dépassé', 'very_high', 99, 'low')], { completed_at: '2026-11-01T10:00:00Z' });
  ctx.audits.seed(
    'awa-nov',
    ctx.ws.id,
    [rec('Bio sans appel à l’action', 'high', 80, 'low'), rec('Publications irrégulières', 'medium', 50, 'medium')],
    {
      completed_at: '2026-12-01T10:00:00Z',
    },
  );
  ctx.audits.seed(
    'baobab-nov',
    'ws-baobab',
    [rec('Photo de profil absente', 'very_high', 95, 'low'), rec('Pas de prix affichés', 'low', 20, 'high')],
    {
      type: 'full',
      completed_at: '2026-12-02T09:00:00Z',
    },
  );
  ctx.audits.seed('ancien', 'ws-ancien', [rec('Conseil d’un client archivé', 'very_high', 100, 'low')]);
  return ctx;
}

const items = () => within(screen.getByRole('region', { name: 'Liste des conseils' })).getAllByRole('listitem');
/** Constats affichés, lus dans la ligne d'action (« Action : <constat> ») de chaque conseil. */
const titles = () => items().map((li) => li.querySelector('p')?.textContent?.replace('Action : ', ''));

describe('page Conseils', () => {
  it('conseils du dernier audit de chaque espace actif, par priorité, avec leur audit ; accessible', async () => {
    const { services, audits } = withAdvice();
    audits.accepted.add('awa-nov-r0');
    const { container } = renderApp('/conseils', services);
    await heading('Conseils');
    await waitFor(() =>
      expect(titles()).toEqual(['Photo de profil absente', 'Bio sans appel à l’action', 'Publications irrégulières', 'Pas de prix affichés']),
    );
    expect(audits.adviceCalls.at(-1)).toEqual(['awa-nov', 'baobab-nov']);
    expect(screen.queryByText('Conseil dépassé')).not.toBeInTheDocument();
    expect(screen.queryByText('Conseil d’un client archivé')).not.toBeInTheDocument();
    expect(screen.getByText('4 conseils')).toBeInTheDocument();
    const [first, second] = items();
    expect(within(first as HTMLElement).getByText('Priorité très haute')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByText('Action : Photo de profil absente')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByRole('link')).toHaveTextContent('Maquis Le Baobab · Audit complet du 2 décembre 2026');
    expect(within(second as HTMLElement).getByText('Retenue dans le plan')).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(within(first as HTMLElement).getByRole('link'));
    await heading('Audit complet');
    expect(location.current).toBe('/audits/baobab-nov');
  });

  it('filtres cumulables et effacement', async () => {
    const { services, audits } = withAdvice();
    audits.accepted.add('awa-nov-r0');
    renderApp('/conseils', services);
    await waitFor(() => expect(items()).toHaveLength(4));
    fireEvent.change(screen.getByLabelText('Espace'), { target: { value: 'ws-baobab' } });
    expect(titles()).toEqual(['Photo de profil absente', 'Pas de prix affichés']);
    fireEvent.change(screen.getByLabelText('Effort'), { target: { value: 'high' } });
    expect(titles()).toEqual(['Pas de prix affichés']);
    expect(screen.getByText('1 conseil correspondant aux filtres')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Priorité'), { target: { value: 'very_high' } });
    expect(screen.getByText('Aucun conseil ne correspond à ces filtres.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(items()).toHaveLength(4);
    fireEvent.change(screen.getByLabelText('État'), { target: { value: 'accepted' } });
    expect(titles()).toEqual(['Bio sans appel à l’action']);
    fireEvent.change(screen.getByLabelText('État'), { target: { value: 'open' } });
    expect(items()).toHaveLength(3);
  });

  it('sans audit terminé : état vide qui mène à la page Audits ; entrée de navigation', async () => {
    const { services, audits } = setup();
    const { container } = renderApp('/', services);
    await heading(/Bonjour/);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigation principale' })).getByRole('link', { name: 'Conseils' }));
    await heading('Conseils');
    expect(await screen.findByRole('heading', { level: 2, name: 'Aucun conseil pour l’instant' })).toBeInTheDocument();
    expect(audits.adviceCalls).toEqual([]);
    expect(await axeViolations(container)).toEqual([]);
    fireEvent.click(screen.getByRole('link', { name: 'Lancer un audit' }));
    await heading('Audits');
  });

  it('audit sans recommandation justifiable : le dit, sans rien inventer', async () => {
    const { services, audits, ws } = setup();
    audits.seed('vide', ws.id, []);
    renderApp('/conseils', services);
    expect(await screen.findByText('Les derniers audits n’ont produit aucune recommandation justifiable par leurs données.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Priorité')).not.toBeInTheDocument();
  });

  it('conseils indisponibles puis reprise', async () => {
    const { services, audits } = withAdvice();
    audits.failAdvice = 2;
    renderApp('/conseils', services);
    expect(await screen.findByRole('heading', { level: 2, name: 'Conseils indisponibles' }, { timeout: 4000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(items()).toHaveLength(4));
  });
});
