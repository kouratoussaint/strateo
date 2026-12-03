import { contrastRatioHex } from '@strateo/visual-engine';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeServices, onboard } from '../../test/fakes';
import { renderApp } from '../../test/render-app';
import { parseCount } from './CalculatorTool';

function setup(mode: 'business' | 'smm' = 'business') {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, mode, { name: 'Maison Lysa' });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  return { ...ctx, ws };
}

const panel = (name: string) => screen.getByRole('tabpanel', { name });

describe('outils', () => {
  it('accès : navigation en mode entreprise, accueil en mode SMM', async () => {
    const business = setup('business');
    const { unmount } = renderApp('/', business.services);
    const nav = await screen.findAllByRole('link', { name: 'Outils' });
    expect(nav.length).toBeGreaterThan(0);
    unmount();
    const smm = setup('smm');
    renderApp('/', smm.services);
    fireEvent.click(within(await screen.findByRole('navigation', { name: 'Raccourcis' })).getByRole('link', { name: 'Outils' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Outils' })).toBeInTheDocument();
  });

  it('texte : appels à l’action, contacts, hashtags et mots-clés repérés, sans note ; accessible', async () => {
    const { services } = setup();
    const { container } = renderApp('/outils', services);
    await screen.findByRole('heading', { level: 1, name: 'Outils' });
    const p = panel('Texte');
    fireEvent.change(within(p).getByLabelText('Texte à analyser'), {
      target: { value: 'Pagnes tissés à Ouagadougou. Commandez sur WhatsApp au +226 70 00 00 00 ! #pagne #faso @lysa' },
    });
    fireEvent.change(within(p).getByLabelText('Mots-clés de l’activité'), { target: { value: 'pagne, tissage' } });
    fireEvent.click(within(p).getByRole('button', { name: 'Analyser le texte' }));
    const results = await within(p).findByRole('region', { name: 'Résultats de l’analyse du texte' });
    expect(within(results).getByText('#pagne')).toBeInTheDocument();
    expect(within(results).getByText('@lysa')).toBeInTheDocument();
    expect(within(results).getByText('+22670000000')).toBeInTheDocument();
    expect(within(results).getByText(/^50\s%$/)).toBeInTheDocument();
    expect(within(results).getByText(/sans note ni jugement/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('visuel : mesures de l’image décodée sur l’appareil, formats, couleurs de marque d’un espace ; image illisible', async () => {
    const { services, brand, ws, imageDecoder } = setup();
    brand.kits.set(ws.id, { brandName: null, palette: ['#041B3D', '#59DFBE'], fonts: [], notes: null, logo: null });
    renderApp('/outils', services);
    await screen.findByRole('heading', { level: 1, name: 'Outils' });
    fireEvent.click(screen.getByRole('tab', { name: 'Visuel' }));
    const p = panel('Visuel');
    fireEvent.change(within(p).getByLabelText('Image à analyser'), { target: { files: [new File([new Uint8Array(4)], 'visuel.png')] } });
    fireEvent.change(within(p).getByLabelText('Couleurs de marque de l’espace'), { target: { value: ws.id } });
    expect(await within(p).findByText('#59DFBE')).toBeInTheDocument();
    fireEvent.click(within(p).getByRole('button', { name: 'Analyser l’image' }));
    const results = await within(p).findByRole('region', { name: 'Résultats de l’analyse de l’image' });
    expect(within(results).getByText(/1080 × 1080 px · Carré/)).toBeInTheDocument();
    expect(within(results).getByText('Proche des couleurs de marque').nextElementSibling?.textContent).not.toBe('N/D');
    expect(within(results).getAllByText(/Instagram/).length).toBeGreaterThan(0);

    imageDecoder.next = new (await import('../../lab/decode-image')).ImageDecodeError('Ce fichier n’a pas pu être lu comme une image.');
    fireEvent.click(within(p).getByRole('button', { name: 'Analyser l’image' }));
    expect(await within(p).findByText('Ce fichier n’a pas pu être lu comme une image.')).toBeInTheDocument();
  });

  it('palette : contraste WCAG d’un texte sur un fond et des couleurs d’un kit', async () => {
    const { services, brand, ws } = setup();
    brand.kits.set(ws.id, { brandName: null, palette: ['#041B3D', '#59DFBE', '#FFFFFF'], fonts: [], notes: null, logo: null });
    renderApp('/outils', services);
    await screen.findByRole('heading', { level: 1, name: 'Outils' });
    fireEvent.click(screen.getByRole('tab', { name: 'Palette' }));
    const p = panel('Palette');
    const expected = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(contrastRatioHex('#041B3D', '#FFFFFF'));
    expect(within(p).getByText(`Rapport de contraste : ${expected} : 1`)).toBeInTheDocument();
    expect(within(p).getAllByText('Conforme')).toHaveLength(4);
    fireEvent.change(within(p).getByLabelText('Couleur du texte'), { target: { value: '#949494' } });
    expect(within(p).getAllByText('Insuffisant').length).toBeGreaterThan(0);
    fireEvent.change(within(p).getByLabelText('Couleur du fond'), { target: { value: 'bleu' } });
    expect(within(p).getByText('Code couleur attendu : # suivi de 6 caractères.')).toBeInTheDocument();
    fireEvent.change(within(p).getByLabelText('Couleurs de marque de l’espace'), { target: { value: ws.id } });
    const table = await within(p).findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByText('#041B3D / #59DFBE')).toBeInTheDocument();
  });

  it('calculateur : formules des audits, N/D pour une donnée manquante ou un dénominateur nul, jamais 0', async () => {
    const { services } = setup();
    renderApp('/outils', services);
    await screen.findByRole('heading', { level: 1, name: 'Outils' });
    fireEvent.click(screen.getByRole('tab', { name: 'Calculateur' }));
    const p = panel('Calculateur');
    const card = within(p).getByRole('heading', { name: 'Taux d’engagement (portée)' }).parentElement as HTMLElement;
    expect(within(card).getByText('N/D')).toBeInTheDocument();
    expect(within(card).getByText('Donnée manquante')).toBeInTheDocument();
    fireEvent.change(within(card).getByLabelText('Interactions de la période'), { target: { value: '50' } });
    fireEvent.change(within(card).getByLabelText('Portée unique du compte'), { target: { value: '0' } });
    expect(within(card).getByText('Dénominateur nul')).toBeInTheDocument();
    fireEvent.change(within(card).getByLabelText('Portée unique du compte'), { target: { value: '1 200' } });
    await waitFor(() => expect(within(card).getByText(/^4,17\s%$/)).toBeInTheDocument());
    expect(within(card).getByText(/Interactions de la période ÷ portée unique/)).toBeInTheDocument();
    fireEvent.change(within(card).getByLabelText('Portée unique du compte'), { target: { value: '12,5' } });
    expect(within(card).getByText('Nombre entier positif attendu (sans virgule ni signe).')).toBeInTheDocument();
  });

  it('saisie des nombres : vide = N/D, espaces de milliers acceptés', () => {
    expect(parseCount('')).toEqual({ value: null, error: null });
    expect(parseCount('1 200')).toEqual({ value: 1200, error: null });
    expect(parseCount('-3').error).not.toBeNull();
    expect(parseCount('99999999999999999999').error).toBe('Nombre trop grand.');
  });
});
