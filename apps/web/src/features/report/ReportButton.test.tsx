import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeServices, onboard, TINY_PNG } from '../../test/fakes';
import { renderApp } from '../../test/render-app';

const downloadReport = vi.fn();
vi.mock('../../report/download', () => ({ downloadReport: (...args: unknown[]) => downloadReport(...args) }));

function setup() {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, 'business', { name: 'Maison Lysa' });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  ctx.audits.seed('audit-1', ws.id, [
    { criterion_id: 'P01', rule_id: 'R1', observation: 'Bio sans appel à l’action', action: 'Ajouter un lien', priority: 80, priority_level: 'high', effort: 'low', kpi: null },
  ]);
  return { ...ctx, ws };
}

describe('rapport PDF depuis la page d’audit', () => {
  beforeEach(() => downloadReport.mockReset());

  it('génère le rapport avec les données de l’audit, de l’espace et du plan', async () => {
    downloadReport.mockResolvedValue({ fileName: 'strateo-rapport-maison-lysa-2026-11-30.pdf', bytes: 1000 });
    const { services } = setup();
    const { container } = renderApp('/audits/audit-1', services);
    const button = await screen.findByRole('button', { name: 'Télécharger le rapport PDF' });
    await screen.findByText(/Choisissez les recommandations/);
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(await screen.findByText('Rapport enregistré : strateo-rapport-maison-lysa-2026-11-30.pdf')).toBeInTheDocument();
    expect(downloadReport).toHaveBeenCalledTimes(1);
    const [input] = downloadReport.mock.calls[0] as [Record<string, unknown>];
    expect(input).toMatchObject({ workspaceName: 'Maison Lysa', preparedBy: 'Awa', plan: null, timezone: 'Africa/Ouagadougou' });
    expect((input.audit as { id: string }).id).toBe('audit-1');
    expect(input.generatedAt).toBeInstanceOf(Date);
    expect(downloadReport.mock.calls[0]?.[1]).toEqual({ client: null, preparer: null });
    expect(await axeViolations(container)).toEqual([]);
  });

  it('logos du kit de marque et du préparateur transmis au rapport (ADR-0033)', async () => {
    downloadReport.mockResolvedValue({ fileName: 'r.pdf', bytes: 1 });
    const { services, brand, ws, auth } = setup();
    const png = btoa(String.fromCharCode(...TINY_PNG));
    brand.kits.set(ws.id, { brandName: null, palette: [], fonts: [], notes: null, logo: { png, sha256: 'a'.repeat(64) } });
    brand.logos.set(auth.user?.id ?? '', { png, sha256: 'b'.repeat(64) });
    renderApp('/audits/audit-1', services);
    await screen.findByText(/Choisissez les recommandations/);
    fireEvent.click(await screen.findByRole('button', { name: 'Télécharger le rapport PDF' }));
    await screen.findByText('Rapport enregistré : r.pdf');
    expect(downloadReport.mock.calls[0]?.[1]).toEqual({ client: TINY_PNG, preparer: TINY_PNG });
  });

  it('échec : message clair et nouvelle tentative possible', async () => {
    downloadReport.mockRejectedValueOnce(new Error('réseau')).mockResolvedValueOnce({ fileName: 'r.pdf', bytes: 1 });
    const { services } = setup();
    renderApp('/audits/audit-1', services);
    await screen.findByText(/Choisissez les recommandations/);
    fireEvent.click(await screen.findByRole('button', { name: 'Télécharger le rapport PDF' }));
    expect(await screen.findByText('Rapport non généré')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le rapport PDF' }));
    expect(await screen.findByText('Rapport enregistré : r.pdf')).toBeInTheDocument();
    expect(screen.queryByText('Rapport non généré')).not.toBeInTheDocument();
  });
});
