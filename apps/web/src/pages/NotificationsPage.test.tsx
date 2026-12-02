import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axeViolations } from '../test/axe';
import { fakeServices, onboard } from '../test/fakes';
import { location, renderApp } from '../test/render-app';

function setup() {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, 'business', { name: 'Maison Lysa' });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  return { ...ctx, ws, userId: account.id };
}

const bell = () => screen.getByRole('link', { name: /^Notifications/ });

describe('notifications (ADR-0037)', () => {
  it('pastille de l’en-tête, liste, lecture, retrait, lien vers l’espace', async () => {
    const { services, notifications, ws, userId } = setup();
    notifications.add(userId, {
      type: 'task_due',
      title: 'Tâche à échéance : Publier la promotion',
      body: 'Maison Lysa · plan « Plan 30 jours » · échéance le 02/12/2026',
      workspaceId: ws.id,
    });
    notifications.add(userId, {
      type: 'sync_completed',
      title: 'Audit enregistré après reconnexion : Maison Lysa',
      body: 'Visuel · période du 01/11/2026 au 30/11/2026',
      workspaceId: ws.id,
    });
    notifications.add(userId, { type: 'task_due', title: 'Ancien rappel', readAt: '2026-12-01T10:00:00.000Z' });
    notifications.add('quelqu-un-d-autre', { type: 'task_due', title: 'Pas pour moi' });

    const { container } = renderApp('/', services);
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications, 2 non lues'));
    fireEvent.click(bell());
    expect(await screen.findByRole('heading', { level: 1, name: 'Notifications' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Notifications' });
    // Plus récentes d'abord ; jamais celles d'une autre personne.
    expect(within(list).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Ancien rappel',
      'Audit enregistré après reconnexion : Maison Lysa',
      'Tâche à échéance : Publier la promotion',
    ]);
    expect(screen.queryByText('Pas pour moi')).not.toBeInTheDocument();
    expect(within(list).getAllByText('Non lue')).toHaveLength(2);
    expect(notifications.refreshCalls).toBeGreaterThanOrEqual(2);
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Marquer comme lue : Tâche à échéance : Publier la promotion' }));
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications, 1 non lue'));
    expect(within(list).getAllByText('Non lue')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Retirer : Ancien rappel' }));
    await waitFor(() => expect(screen.queryByText('Ancien rappel')).not.toBeInTheDocument());
    expect(notifications.rows.find((n) => n.title === 'Ancien rappel')?.dismissedAt).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Tout marquer comme lu' }));
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications'));
    expect(screen.queryByRole('button', { name: 'Tout marquer comme lu' })).not.toBeInTheDocument();

    fireEvent.click(within(list).getAllByRole('link', { name: 'Ouvrir l’espace' })[0] as HTMLElement);
    await waitFor(() => expect(location.current).toBe(`/espaces/${ws.id}`));
  });

  it('aucune notification', async () => {
    const { services } = setup();
    renderApp('/notifications', services);
    expect(await screen.findByRole('heading', { level: 2, name: 'Aucune notification' })).toBeInTheDocument();
    expect(bell()).toHaveAccessibleName('Notifications');
  });

  it('liste indisponible puis reprise ; action refusée signalée sans rien perdre', async () => {
    const { services, notifications, userId } = setup();
    notifications.add(userId, { type: 'task_due', title: 'Rappel' });
    // Deux échecs : la tentative automatique unique échoue aussi, l'erreur est alors affichée.
    notifications.failList = 2;
    renderApp('/notifications', services);
    expect(await screen.findByRole('heading', { level: 2, name: 'Notifications indisponibles' }, { timeout: 4000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Rappel' })).toBeInTheDocument();

    notifications.failNext = 'network';
    fireEvent.click(screen.getByRole('button', { name: 'Marquer comme lue : Rappel' }));
    expect(await screen.findByText('Action impossible')).toBeInTheDocument();
    expect(screen.getByText('Non lue')).toBeInTheDocument();
    expect(notifications.rows[0]?.readAt).toBeNull();
  });
});
