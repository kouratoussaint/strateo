import { screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeServices, onboard } from '../test/fakes';
import { renderApp } from '../test/render-app';
import { APP_VERSION, compareVersions, pageControls, updateStatus } from './versions';

describe('versions des applications (ADR-0038)', () => {
  it('comparaison numérique X.Y.Z (mêmes cas que Dart)', () => {
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.2.0', '1.10.0')).toBe(-1);
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1);
    expect(compareVersions('0.1.0', '0.1.1')).toBe(-1);
    expect(compareVersions('1.0', '1.0.0')).toBeNull();
    expect(compareVersions('1.0.0-beta', '1.0.0')).toBeNull();
  });

  it('nécessaire sous la version minimale ; disponible sous la dernière (Android) ; rien sinon', () => {
    expect(updateStatus('0.1.0', { web_min: '0.2.0' }, 'web')).toEqual({ kind: 'required', version: '0.2.0' });
    expect(updateStatus('0.2.0', { web_min: '0.2.0' }, 'web')).toBeNull();
    expect(updateStatus('0.1.0', { android_min: '0.2.0', web_min: '0.0.1' }, 'web')).toBeNull();
    expect(updateStatus('0.1.0', { android_min: '0.1.0', android_latest: '0.3.0' }, 'android')).toEqual({ kind: 'available', version: '0.3.0' });
    expect(updateStatus('0.1.0', { android_min: '0.2.0', android_latest: '0.3.0' }, 'android')).toEqual({ kind: 'required', version: '0.2.0' });
    expect(updateStatus('0.1.0', { android_latest: '0.3.0' }, 'web')).toBeNull();
    expect(updateStatus('0.1.0', {}, 'android')).toBeNull();
  });

  it('version de l’application tirée de package.json', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('bandeau : version qui n’est plus prise en charge, rechargement proposé', async () => {
    const ctx = fakeServices();
    const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
    onboard(ctx, account, 'business', { name: 'Maison Lysa' });
    ctx.auth.signInAs(account);
    ctx.admin.versions = { web_min: '99.0.0' };
    const reload = vi.spyOn(pageControls, 'reload').mockImplementation(() => undefined);
    renderApp('/', ctx.services);
    expect(await screen.findByText('Nouvelle version de Stratéo')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Cette version \\(${APP_VERSION.replace(/\./g, '\\.')}\\) n’est plus prise en charge`))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recharger la page' }));
    expect(reload).toHaveBeenCalledOnce();
    reload.mockRestore();
  });

  it('version à jour : aucun bandeau', async () => {
    const ctx = fakeServices();
    const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
    onboard(ctx, account, 'business', { name: 'Maison Lysa' });
    ctx.auth.signInAs(account);
    ctx.admin.versions = { web_min: '0.0.1', android_latest: '99.0.0' };
    renderApp('/', ctx.services);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    expect(screen.queryByText('Nouvelle version de Stratéo')).not.toBeInTheDocument();
  });
});
