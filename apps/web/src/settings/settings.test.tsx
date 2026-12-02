import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard } from '../test/fakes';
import { renderApp } from '../test/render-app';
import { applyMotion, DEFAULT_PREFERENCES, readPreferences, writePreferences } from './preferences';

vi.mock('../report/download', () => ({ downloadReport: vi.fn(async () => ({ fileName: 'rapport.pdf', bytes: 1 })) }));

const store = (value: string | null) => ({ getItem: () => value });

function setup() {
  const ctx = fakeServices();
  const user = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, user, 'business', { name: 'Maison Lysa' });
  ctx.auth.signInAs(user);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  ctx.audits.seed('audit-1', ws.id, [{ criterion_id: 'PROFILE_001', observation: 'Bio sans appel', action: 'Agir', priority: 1, priority_level: 'high' }]);
  return { ...ctx, ws };
}

describe('préférences de confort', () => {
  it('lecture tolérante : défauts (sons désactivés), JSON illisible, valeurs hors bornes', () => {
    expect(DEFAULT_PREFERENCES).toEqual({ sounds: false, volume: 0.6, motion: 'system' });
    expect(readPreferences(store(null))).toEqual(DEFAULT_PREFERENCES);
    expect(readPreferences(store('{oups'))).toEqual(DEFAULT_PREFERENCES);
    expect(readPreferences(store('{"sounds":true,"volume":3,"motion":"vite"}'))).toEqual({ sounds: true, volume: 0.6, motion: 'system' });
    expect(readPreferences(store('{"sounds":true,"volume":0.2,"motion":"reduce"}'))).toEqual({ sounds: true, volume: 0.2, motion: 'reduce' });
    const saved: Record<string, string> = {};
    writePreferences({ sounds: true, volume: 0.4, motion: 'reduce' }, { setItem: (k, v) => (saved[k] = v) });
    expect(JSON.parse(saved['strateo.preferences'] as string)).toEqual({ sounds: true, volume: 0.4, motion: 'reduce' });
    expect(() => writePreferences(DEFAULT_PREFERENCES, { setItem: () => { throw new Error('plein'); } })).not.toThrow();
    const root = document.createElement('html');
    applyMotion('reduce', root);
    expect(root.getAttribute('data-motion')).toBe('reduce');
    applyMotion('system', root);
    expect(root.hasAttribute('data-motion')).toBe(false);
  });

  it('réglages du profil : animations réduites, sons et volume mémorisés, essai du son', async () => {
    const { services } = setup();
    const player = vi.fn();
    const { container, unmount } = renderApp('/profil', services, { soundPlayer: player });
    const sounds = await screen.findByRole('checkbox', { name: /^Sons/ });
    expect(sounds).not.toBeChecked();
    expect(screen.getByLabelText('Volume')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Essayer' })).toBeDisabled();
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Réduites' }));
    expect(document.documentElement.getAttribute('data-motion')).toBe('reduce');
    expect(screen.getByRole('button', { name: 'Réduites' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(sounds);
    fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '30' } });
    expect(screen.getByText('30 %')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Essayer' }));
    expect(player).toHaveBeenCalledWith('success', 0.3);
    await waitFor(() => expect(JSON.parse(localStorage.getItem('strateo.preferences') ?? '{}')).toEqual({ sounds: true, volume: 0.3, motion: 'reduce' }));

    unmount();
    renderApp('/profil', services, { soundPlayer: player });
    expect(await screen.findByRole('checkbox', { name: /^Sons/ })).toBeChecked();
    expect(screen.getByText('30 %')).toBeInTheDocument();
  });

  it('sons joués seulement s’ils sont activés : rapport prêt, plan créé', async () => {
    const { services } = setup();
    const player = vi.fn();
    const first = renderApp('/audits/audit-1', services, { soundPlayer: player });
    await screen.findByText(/Choisissez les recommandations/);
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le rapport PDF' }));
    await screen.findByText('Rapport enregistré : rapport.pdf');
    expect(player).not.toHaveBeenCalled();
    first.unmount();

    localStorage.setItem('strateo.preferences', JSON.stringify({ sounds: true, volume: 0.5, motion: 'system' }));
    renderApp('/audits/audit-1', services, { soundPlayer: player });
    const card = (await screen.findByRole('heading', { level: 2, name: 'Plan d’action' })).parentElement as HTMLElement;
    fireEvent.click(await screen.findByRole('button', { name: 'Télécharger le rapport PDF' }));
    await screen.findByText('Rapport enregistré : rapport.pdf');
    expect(player).toHaveBeenCalledWith('report_ready', 0.5);
    fireEvent.click(await within(card).findByRole('button', { name: /^Créer le plan/ }));
    await waitFor(() => expect(player).toHaveBeenCalledWith('success', 0.5));
  });
});
