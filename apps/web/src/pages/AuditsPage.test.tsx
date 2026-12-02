import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AccountMode } from '../data/profiles';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard } from '../test/fakes';
import { location, renderApp } from '../test/render-app';

const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name });

function setup(mode: AccountMode = 'smm') {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, mode, { name: 'Boutique Awa' });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  return { ...ctx, ws };
}

/** Deux clients actifs et un archivé, avec des audits de types et de dates différents. */
function withClients() {
  const ctx = setup('smm');
  ctx.workspaces.rows.push({ ...ctx.ws, id: 'ws-baobab', name: 'Maquis Le Baobab' });
  ctx.workspaces.rows.push({ ...ctx.ws, id: 'ws-ancien', name: 'Ancien client', archived: true });
  ctx.audits.seed('a-awa-oct', ctx.ws.id, [], {
    platform: 'Instagram',
    period_start: '2026-10-01',
    period_end: '2026-10-31',
    completed_at: '2026-11-01T10:00:00Z',
  });
  ctx.audits.seed('a-baobab', 'ws-baobab', [], {
    type: 'full',
    platform: 'Facebook',
    score: { status: 'partial', global_score: 61.25, coverage: 72, weights_source: 'default', engine_version: 'test' },
  });
  ctx.audits.seed('a-ancien', 'ws-ancien', [], { platform: 'TikTok' });
  return ctx;
}

const rows = () =>
  within(screen.getByRole('region', { name: 'Audits réalisés' }))
    .getAllByRole('link')
    .map((l) => l.textContent ?? '');

describe('page Audits', () => {
  it('liste les audits de tous les espaces, filtres par espace et par type, accessible', async () => {
    const { services } = withClients();
    const { container } = renderApp('/audits', services);
    await heading('Audits');
    await waitFor(() => expect(rows()).toHaveLength(3));
    const [first, second, third] = rows();
    expect(first).toMatch(/Profil · TikTok.*Ancien client \(espace archivé\)/);
    expect(second).toMatch(/Audit complet · Facebook.*Maquis Le Baobab.*61,3 \/ 100.*Score partiel/);
    expect(third).toMatch(/Profil · Instagram.*Boutique Awa.*Période du 1 oct\. 2026 au 31 oct\. 2026.*Score non publié/);
    expect(screen.getByText('3 audits')).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.change(screen.getByLabelText('Espace'), { target: { value: 'ws-baobab' } });
    expect(rows()).toHaveLength(1);
    expect(screen.getByText('1 audit correspondant aux filtres')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Type d’audit'), { target: { value: 'profile' } });
    expect(screen.getByText('Aucun audit ne correspond à ces filtres.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(rows()).toHaveLength(3);
    expect(screen.getByLabelText('Type d’audit')).toHaveValue('');

    fireEvent.click(screen.getByRole('link', { name: /Maquis Le Baobab/ }));
    await heading('Audit complet');
    expect(location.current).toBe('/audits/a-baobab');
  });

  it('lancement : choix parmi les espaces actifs seulement', async () => {
    const { services } = withClients();
    renderApp('/audits', services);
    const select = await screen.findByLabelText('Espace à auditer');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Boutique Awa', 'Maquis Le Baobab']);
    fireEvent.change(select, { target: { value: 'ws-baobab' } });
    fireEvent.click(screen.getByRole('button', { name: 'Nouvel audit' }));
    await heading('Nouvel audit');
    expect(location.current).toBe('/espaces/ws-baobab/audits/nouveau');
  });

  it('entreprise sans audit : état vide, lancement direct pour son espace, entrée de navigation', async () => {
    const { services, ws } = setup('business');
    const { container } = renderApp('/', services);
    await heading(/Bonjour/);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigation principale' })).getByRole('link', { name: 'Audits' }));
    await heading('Audits');
    expect(await screen.findByRole('heading', { level: 3, name: 'Aucun audit pour l’instant' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Espace')).not.toBeInTheDocument();
    expect(screen.getByText('Pour l’espace Boutique Awa.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nouvel audit' })).toHaveAttribute('href', `/espaces/${ws.id}/audits/nouveau`);
    expect(document.body.textContent).not.toMatch(/\d+\s*\/\s*100/);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('aucun espace actif : invite à ajouter un client', async () => {
    const { services, ws } = setup('smm');
    ws.archived = true;
    renderApp('/audits', services);
    expect(await screen.findByText(/Aucun espace actif à auditer/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ajouter un client' })).toHaveAttribute('href', '/clients');
    expect(screen.queryByRole('button', { name: 'Nouvel audit' })).not.toBeInTheDocument();
  });

  it('liste indisponible puis reprise', async () => {
    const { services, audits } = withClients();
    // Deux échecs : la tentative automatique unique échoue aussi, l'erreur est alors affichée.
    audits.failListAll = 2;
    renderApp('/audits', services);
    expect(await screen.findByRole('heading', { level: 3, name: 'Audits indisponibles' }, { timeout: 4000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(rows()).toHaveLength(3));
  });
});
