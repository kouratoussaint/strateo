import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeServices, onboard, TINY_JPEG_HEADER, TINY_PNG } from '../../test/fakes';
import { renderApp } from '../../test/render-app';

function setup() {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, 'smm', { name: 'Maison Lysa' });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  return { ...ctx, ws, account };
}

const brandCard = async () => {
  const h = await screen.findByRole('heading', { level: 2, name: 'Kit de marque' });
  const card = h.closest<HTMLElement>('.rounded-card');
  if (!card) throw new Error('carte absente');
  return card;
};

const pick = (input: HTMLElement, bytes: Uint8Array, name = 'logo.png') =>
  fireEvent.change(input, { target: { files: [new File([bytes as BlobPart], name)] } });

describe('kit de marque d’un espace', () => {
  it('logo réduit sur l’appareil puis enregistré, palette, polices et notes ; accessible', async () => {
    const { services, brand, logoCodec, ws } = setup();
    const { container } = renderApp(`/espaces/${ws.id}`, services);
    const card = await brandCard();
    expect(await within(card).findByText('Aucun logo.')).toBeInTheDocument();

    pick(within(card).getByLabelText('Choisir le logo du client'), TINY_JPEG_HEADER, 'logo.jpg');
    expect(await within(card).findByRole('img', { name: 'Logo de Maison Lysa' })).toHaveAttribute('src', expect.stringMatching(/^data:image\/png;base64,iVBORw0KGgo/));
    expect(logoCodec.calls).toEqual([{ format: 'jpeg', max: 400 }]);
    await waitFor(() => expect(brand.kits.get(ws.id)?.logo?.sha256).toMatch(/^[0-9a-f]{64}$/));

    fireEvent.change(within(card).getByLabelText('Nouvelle couleur'), { target: { value: '#59dfbe' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Ajouter #59DFBE' }));
    fireEvent.change(within(card).getByLabelText('Nouvelle couleur'), { target: { value: '#041b3d' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Ajouter #041B3D' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Retirer la couleur #59DFBE' }));
    fireEvent.change(within(card).getByLabelText('Polices'), { target: { value: 'Inter, Playfair Display, inter' } });
    fireEvent.change(within(card).getByLabelText('Notes'), { target: { value: 'Ton chaleureux, logo sur fond clair.' } });
    fireEvent.change(within(card).getByLabelText('Nom de la marque'), { target: { value: '  Maison   Lysa ' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Enregistrer le kit de marque' }));
    expect(await within(card).findByText('Kit de marque enregistré')).toBeInTheDocument();
    expect(brand.kits.get(ws.id)).toMatchObject({
      brandName: 'Maison Lysa',
      palette: ['#041B3D'],
      fonts: ['Inter', 'Playfair Display'],
      notes: 'Ton chaleureux, logo sur fond clair.',
      logo: expect.objectContaining({ png: expect.stringMatching(/^iVBORw0KGgo/) }),
    });
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(within(card).getByRole('button', { name: 'Retirer le logo' }));
    await waitFor(() => expect(brand.kits.get(ws.id)?.logo).toBeNull());
    expect(await within(card).findByText('Aucun logo.')).toBeInTheDocument();
  });

  it('fichier qui n’est pas une image : refusé sans rien envoyer ; trop de polices signalé', async () => {
    const { services, brand, logoCodec, ws } = setup();
    renderApp(`/espaces/${ws.id}`, services);
    const card = await brandCard();
    pick(await within(card).findByLabelText('Choisir le logo du client'), new TextEncoder().encode('<svg/>'), 'logo.svg');
    expect(await within(card).findByText(/Format non pris en charge/)).toBeInTheDocument();
    expect(logoCodec.calls).toHaveLength(0);
    expect(brand.kits.size).toBe(0);
    fireEvent.change(within(card).getByLabelText('Polices'), { target: { value: 'A, B, C, D, E, F, G' } });
    expect(within(card).getByText('6 polices au plus.')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Enregistrer le kit de marque' })).toBeDisabled();
  });

  it('espace archivé : kit en lecture seule', async () => {
    const { services, brand, workspaces, ws } = setup();
    brand.kits.set(ws.id, { brandName: null, palette: ['#041B3D'], fonts: ['Inter'], notes: null, logo: null });
    const row = workspaces.rows.find((w) => w.id === ws.id);
    if (row) row.archived = true;
    renderApp(`/espaces/${ws.id}`, services);
    const card = await brandCard();
    expect(await within(card).findByText('#041B3D')).toBeInTheDocument();
    expect(within(card).getByText('Inter')).toBeInTheDocument();
    expect(within(card).queryByLabelText('Choisir le logo du client')).not.toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Enregistrer le kit de marque' })).not.toBeInTheDocument();
  });
});

describe('logo des rapports du préparateur', () => {
  it('ajouté depuis le profil, propre au compte, puis retiré', async () => {
    const { services, brand, account } = setup();
    const { container } = renderApp('/profil', services);
    const h = await screen.findByRole('heading', { level: 2, name: 'Logo de vos rapports' });
    const card = h.closest<HTMLElement>('.rounded-card') as HTMLElement;
    pick(await within(card).findByLabelText('Choisir votre logo'), TINY_PNG);
    expect(await within(card).findByRole('img', { name: 'Votre logo' })).toBeInTheDocument();
    await waitFor(() => expect(brand.logos.get(account.id)).toBeDefined());
    expect(await axeViolations(container)).toEqual([]);
    fireEvent.click(within(card).getByRole('button', { name: 'Retirer le logo' }));
    await waitFor(() => expect(brand.logos.has(account.id)).toBe(false));
  });
});
