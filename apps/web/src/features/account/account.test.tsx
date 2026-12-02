import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeServices, onboard } from '../../test/fakes';
import { location, renderApp } from '../../test/render-app';

const label = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\*)?$`);

function setup() {
  const ctx = fakeServices();
  const user = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, user, 'business', { name: 'Maison Lysa' });
  ctx.auth.signInAs(user);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  ctx.audits.seed('audit-1', ws.id, [{ criterion_id: 'PROFILE_001', observation: 'Bio', action: 'Agir', priority: 1, priority_level: 'high' }]);
  return { ...ctx, ws };
}

let blobs: Blob[] = [];
beforeEach(() => {
  blobs = [];
  URL.createObjectURL = vi.fn((b: Blob) => {
    blobs.push(b);
    return 'blob:strateo';
  });
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

describe('vos données', () => {
  it('export JSON de toutes les données du compte, généré sur l’appareil', async () => {
    const { services, plans, ws, brand, auth } = setup();
    brand.kits.set(ws.id, { brandName: null, palette: ['#041B3D'], fonts: ['Inter'], notes: null, logo: { png: 'iVBORw0KGgo', sha256: 'a'.repeat(64) } });
    brand.logos.set(auth.user?.id ?? '', { png: 'iVBORw0KGgo', sha256: 'b'.repeat(64) });
    await plans.create({
      id: 'plan-1',
      workspaceId: ws.id,
      auditId: 'audit-1',
      title: 'Plan',
      horizonDays: 30,
      tasks: [{ id: 't1', recommendationId: null, title: 'Tâche', description: null, priorityLevel: 'low', dueAt: null }],
    });
    const { container } = renderApp('/profil', services);
    fireEvent.click(await screen.findByRole('button', { name: 'Exporter mes données' }));
    expect(await screen.findByText(/^Fichier enregistré : strateo-donnees-\d{4}-\d{2}-\d{2}\.json$/)).toBeInTheDocument();
    const data = JSON.parse(await (blobs[0] as Blob).text()) as {
      format: string;
      version: number;
      account: { email: string; displayName: string; reportLogo: { sha256: string } | null };
      workspaces: {
        name: string;
        brandKit: { palette: string[]; logo: { sha256: string } | null } | null;
        audits: { id: string; recommendations: unknown[]; plan: { tasks: unknown[] } | null }[];
      }[];
      notes: string[];
    };
    expect(data).toMatchObject({ format: 'strateo-export', version: 1, account: { email: 'awa@exemple.bf', displayName: 'Awa' } });
    expect(data.workspaces).toHaveLength(1);
    expect(data.workspaces[0]?.name).toBe('Maison Lysa');
    expect(data.workspaces[0]?.brandKit).toMatchObject({ palette: ['#041B3D'], logo: { sha256: 'a'.repeat(64) } });
    expect(data.account.reportLogo?.sha256).toBe('b'.repeat(64));
    expect(data.workspaces[0]?.audits[0]?.id).toBe('audit-1');
    expect(data.workspaces[0]?.audits[0]?.recommendations).toHaveLength(1);
    expect(data.workspaces[0]?.audits[0]?.plan?.tasks).toHaveLength(1);
    expect(data.notes.join(' ')).toContain('jamais à 0');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('suppression du compte : confirmation exacte, erreur puis reprise, déconnexion et données effacées', async () => {
    const { services, account: repo, workspaces, auth, profiles, audits } = setup();
    renderApp('/profil', services);
    const button = await screen.findByRole('button', { name: 'Supprimer définitivement mon compte' });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(label('Saisissez SUPPRIMER pour confirmer')), { target: { value: 'supprimer' } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(label('Saisissez SUPPRIMER pour confirmer')), { target: { value: 'SUPPRIMER' } });
    expect(button).toBeEnabled();
    repo.failNext = 'network';
    fireEvent.click(button);
    expect(await screen.findByText('Suppression impossible')).toBeInTheDocument();
    expect(auth.user).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement mon compte' }));
    await waitFor(() => expect(auth.user).toBeNull());
    await waitFor(() => expect(location.current).toMatch(/^\/connexion/));
    expect(workspaces.rows).toHaveLength(0);
    expect(audits.saved.size).toBe(0);
    expect(profiles.rows.size).toBe(0);
    expect([...auth.accounts.values()]).toHaveLength(0);
  });
});

describe('suppression d’un espace', () => {
  it('propriétaire : nom exact exigé, puis retour à l’accueil', async () => {
    const { services, ws, workspaces, account: repo } = setup();
    const { container } = renderApp(`/espaces/${ws.id}`, services);
    const card = (await screen.findByRole('heading', { level: 2, name: 'Supprimer l’espace' })).parentElement as HTMLElement;
    const button = within(card).getByRole('button', { name: 'Supprimer définitivement l’espace' });
    expect(button).toBeDisabled();
    fireEvent.change(within(card).getByLabelText(label('Saisissez le nom exact de l’espace')), { target: { value: 'maison lysa' } });
    expect(button).toBeDisabled();
    fireEvent.change(within(card).getByLabelText(label('Saisissez le nom exact de l’espace')), { target: { value: 'Maison Lysa' } });
    expect(await axeViolations(container)).toEqual([]);
    fireEvent.click(button);
    await waitFor(() => expect(location.current).toBe('/'));
    expect(repo.deleteCalls).toEqual([`workspace:${ws.id}`]);
    expect(workspaces.rows).toHaveLength(0);
  });
});
