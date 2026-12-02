import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { animatePageChange, motionMs, parseDuration } from '../lib/motion';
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
    expect(DEFAULT_PREFERENCES).toEqual({ sounds: false, volume: 0.6, motion: 'system', tapSounds: false });
    expect(readPreferences(store(null))).toEqual(DEFAULT_PREFERENCES);
    expect(readPreferences(store('{oups'))).toEqual(DEFAULT_PREFERENCES);
    expect(readPreferences(store('{"sounds":true,"volume":3,"motion":"vite","tapSounds":"oui"}'))).toEqual({
      sounds: true,
      volume: 0.6,
      motion: 'system',
      tapSounds: false,
    });
    // Préférences enregistrées avant l'option des appuis : appuis silencieux.
    expect(readPreferences(store('{"sounds":true,"volume":0.2,"motion":"reduce"}'))).toEqual({ sounds: true, volume: 0.2, motion: 'reduce', tapSounds: false });
    const saved: Record<string, string> = {};
    writePreferences({ sounds: true, volume: 0.4, motion: 'reduce', tapSounds: true }, { setItem: (k, v) => (saved[k] = v) });
    expect(JSON.parse(saved['strateo.preferences'] as string)).toEqual({ sounds: true, volume: 0.4, motion: 'reduce', tapSounds: true });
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
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('strateo.preferences') ?? '{}')).toEqual({ sounds: true, volume: 0.3, motion: 'reduce', tapSounds: false }),
    );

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

  it('son des appuis : seulement si les sons et l’option sont activés (ADR-0051)', async () => {
    const { services } = setup();
    const player = vi.fn();
    renderApp('/profil', services, { soundPlayer: player });
    const tap = await screen.findByRole('checkbox', { name: 'Son à chaque appui sur un bouton' });
    expect(tap).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Réduites' }));
    expect(player).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Sons/ }));
    expect(tap).toBeEnabled();
    // Sons activés, appuis non : un bouton reste silencieux.
    fireEvent.click(screen.getByRole('button', { name: 'Essayer' }));
    expect(player.mock.calls).toEqual([['success', 0.6]]);
    fireEvent.click(tap);
    fireEvent.click(screen.getByRole('button', { name: 'Essayer' }));
    expect(player.mock.calls.slice(1)).toEqual([
      ['tap', 0.6],
      ['success', 0.6],
    ]);
  });

  it('nouvelle notification et perte du réseau : sons joués seulement s’ils sont activés (ADR-0051)', async () => {
    const { services, notifications, auth } = setup();
    const userId = auth.user?.id ?? '';
    notifications.add(userId, { type: 'task_due', title: 'Premier rappel' });
    localStorage.setItem('strateo.preferences', JSON.stringify({ sounds: true, volume: 0.5, motion: 'system' }));
    const player = vi.fn();
    renderApp('/', services, { soundPlayer: player });
    const bell = () => screen.getByRole('link', { name: /^Notifications/ });
    // Premier compte connu : aucun son.
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications, 1 non lue'));
    expect(player).not.toHaveBeenCalledWith('notification', expect.anything());

    notifications.add(userId, { type: 'task_due', title: 'Nouveau rappel' });
    fireEvent.click(bell());
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications, 2 non lues'));
    expect(player.mock.calls.filter(([name]) => name === 'notification')).toEqual([['notification', 0.5]]);

    // Perte du réseau : une fois ; le retour du réseau ne sonne pas.
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(await screen.findByText('Vous êtes hors connexion')).toBeInTheDocument();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(screen.queryByText('Vous êtes hors connexion')).not.toBeInTheDocument());
    expect(player.mock.calls.filter(([name]) => name === 'offline')).toEqual([['offline', 0.5]]);
  });

  it('durées du mouvement lues dans les variables CSS : 0 si réduit, animation de page seulement si la durée est positive', () => {
    expect(parseDuration('250ms')).toBe(250);
    expect(parseDuration(' 0.18s ')).toBe(180);
    expect(parseDuration('0ms')).toBe(0);
    expect(parseDuration('')).toBe(0);
    expect(parseDuration('vite')).toBe(0);
    const tokens: Record<string, string> = { '--st-motion-navigation': '250ms', '--st-motion-tab': '180ms', '--st-motion-offset': '8px' };
    vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({ getPropertyValue: (n: string) => tokens[n] ?? '' }) as CSSStyleDeclaration);
    expect(motionMs('navigation')).toBe(250);
    expect(motionMs('chart')).toBe(0);
    const page = document.createElement('div');
    const animate = vi.fn(() => ({}) as Animation);
    Object.assign(page, { animate });
    // Onglet → onglet : fondu de 180 ms ; vers un sous-écran : fondu et montée de 8 px en 250 ms.
    animatePageChange(page, '/', '/conseils');
    animatePageChange(page, '/audits', '/audits/a1');
    expect(animate.mock.calls).toEqual([
      [[{ opacity: 0 }, { opacity: 1 }], { id: 'st-page', duration: 180, easing: 'ease-out' }],
      [
        [
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'none' },
        ],
        { id: 'st-page', duration: 250, easing: 'ease-out' },
      ],
    ]);
    // Mouvement réduit (système ou réglage) : variables à 0, aucune animation.
    tokens['--st-motion-navigation'] = '0ms';
    tokens['--st-motion-tab'] = '0ms';
    expect(animatePageChange(page, '/', '/audits/a1')).toBeNull();
    expect(animatePageChange(page, '/', '/conseils')).toBeNull();
    expect(animate).toHaveBeenCalledTimes(2);
    // Navigateur sans Web Animations API : rien.
    expect(animatePageChange(document.createElement('div'), '/', '/aide')).toBeNull();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});
