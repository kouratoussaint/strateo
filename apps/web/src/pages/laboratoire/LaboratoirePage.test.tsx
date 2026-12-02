import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ImageDecoder } from '../../lab/decode-image';
import { axeViolations } from '../../test/axe';
import { fakeServices, onboard } from '../../test/fakes';
import { renderApp } from '../../test/render-app';
import { LaboratoirePage } from './LaboratoirePage';

const change = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
/** Carte du conseil portant ce titre. */
const cardOf = (title: string): HTMLElement => {
  const card = screen.getByText(title).closest('li');
  if (card === null) throw new Error(`conseil introuvable : ${title}`);
  return card;
};

/** Image unie de 4 × 4 px, décodée sans navigateur. */
const solidRed: ImageDecoder = async () => ({
  width: 4,
  height: 4,
  data: new Uint8ClampedArray(Array.from({ length: 16 }, () => [255, 0, 0, 255]).flat()),
});

describe('laboratoire : navigation et accessibilité', () => {
  it('est accessible à l’ouverture (axe-core)', async () => {
    const { container } = render(<LaboratoirePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Laboratoire des moteurs' })).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('propose 5 onglets navigables au clavier', () => {
    render(<LaboratoirePage />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Texte', 'Image', 'Statistiques', 'Score', 'Recommandations']);
    const first = screen.getByRole('tab', { name: 'Texte' });
    expect(first).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Recommandations' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Recommandations' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Recommandations' }), { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Texte' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', screen.getByRole('tab', { name: 'Texte' }).id);
  });

  it('est servi par la route /laboratoire en développement, avec un lien depuis le profil', async () => {
    const ctx = fakeServices();
    const { services, auth } = ctx;
    const account = auth.addAccount('awa@exemple.bf', 'Motdepasse1');
    onboard(ctx, account);
    auth.signInAs(account);
    const view = renderApp('/profil', services);
    expect(await screen.findByRole('link', { name: /Laboratoire des moteurs/ })).toHaveAttribute('href', '/laboratoire');
    view.unmount();
    renderApp('/laboratoire', services);
    expect(await screen.findByRole('heading', { level: 1, name: 'Laboratoire des moteurs' })).toBeInTheDocument();
  });

  it('reste accessible par l’ancienne adresse #/laboratoire', async () => {
    renderApp('/#/laboratoire', fakeServices().services);
    expect(await screen.findByRole('heading', { level: 1, name: 'Laboratoire des moteurs' })).toBeInTheDocument();
  });
});

describe('laboratoire : texte → recommandations', () => {
  it('analyse les légendes puis reprend les faits pour déclencher un conseil justifié', async () => {
    const { container } = render(<LaboratoirePage />);
    change('Légendes de publications', 'Nouveau menu ce week-end #Ouaga\n---\nBonne fête à tous !');
    fireEvent.click(screen.getByRole('button', { name: 'Analyser le texte' }));

    const results = screen.getByRole('region', { name: 'Résultats de l’analyse du texte' });
    expect(within(results).getByText('Ensemble des légendes')).toBeInTheDocument();
    expect(within(results).getByText('#ouaga ×1')).toBeInTheDocument();
    expect(within(results).getByText('Part des légendes avec appel à l’action')).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);

    openTab('Recommandations');
    expect(screen.queryByText('Appel à l’action absent')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reprendre les mesures calculées/ }));
    expect(screen.getByLabelText('Part des légendes avec appel à l’action')).toHaveValue('0');
    expect(screen.getByLabelText('Part des légendes avec au moins un hashtag')).toHaveValue('50');

    const card = cardOf('Appel à l’action absent');
    expect(within(card).getByText(/Part des légendes avec appel à l’action : 0\s%/)).toBeInTheDocument();
    expect(within(card).getByText(/Règle REC_012/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('signale une saisie vide sans rien calculer', () => {
    render(<LaboratoirePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Analyser le texte' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Collez au moins une légende ou une biographie.');
  });
});

describe('laboratoire : image', () => {
  it('mesure une image décodée localement et compare aux couleurs de marque', async () => {
    render(<LaboratoirePage decodeImage={solidRed} />);
    openTab('Image');
    const file = new File(['x'], 'rouge.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Images à analyser'), { target: { files: [file] } });
    change('Couleurs de marque (facultatif)', '#FF0000');
    fireEvent.click(screen.getByRole('button', { name: 'Analyser les images' }));

    const results = await screen.findByRole('region', { name: 'Résultats de l’analyse des images' });
    expect(within(results).getByText('rouge.png')).toBeInTheDocument();
    expect(within(results).getAllByText(/#ff0000/i).length).toBeGreaterThan(0);
    expect(within(results).getByText('Part des images dont plus de 20 % des pixels sont écrêtés (convention)', { exact: false })).toBeInTheDocument();
  });

  it('refuse une couleur de marque illisible', () => {
    render(<LaboratoirePage decodeImage={solidRed} />);
    openTab('Image');
    change('Couleurs de marque (facultatif)', 'rouge');
    fireEvent.click(screen.getByRole('button', { name: 'Analyser les images' }));
    expect(screen.getByText(/Couleur non reconnue : rouge/)).toBeInTheDocument();
  });
});

describe('laboratoire : statistiques', () => {
  it('calcule les métriques et garde N/D pour un échantillon', () => {
    render(<LaboratoirePage />);
    openTab('Statistiques');
    change(/^Début/, '2026-11-01');
    change(/^Fin/, '2026-11-14');
    change('Abonnés au début de la période', '200');
    change('Abonnés à la fin de la période', '250');
    change('Publications (facultatif)', '2026-11-03 12:00;image;10;2\n2026-11-05 12:00;reel;30;4');
    fireEvent.click(screen.getByRole('button', { name: 'Calculer les statistiques' }));

    const results = screen.getByRole('region', { name: 'Résultats des statistiques' });
    // Croissance de l’audience, aussi proposée comme fait aux recommandations.
    expect(within(results).getAllByText(/^25\s%$/)).toHaveLength(2);
    expect(within(results).getAllByText(/Liste de publications incomplète/).length).toBeGreaterThan(0);
    expect(within(results).getByText(/2 publications datées dans la période/)).toBeInTheDocument();
  });

  it('indique la ligne fautive au lieu de l’ignorer', () => {
    render(<LaboratoirePage />);
    openTab('Statistiques');
    change(/^Début/, '2026-11-01');
    change(/^Fin/, '2026-11-14');
    change('Publications (facultatif)', '2026-11-03;gif;10');
    fireEvent.click(screen.getByRole('button', { name: 'Calculer les statistiques' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Ligne 1 : Format « gif » inconnu');
  });
});

describe('laboratoire : score', () => {
  it('demande la note d’un critère évalué puis refuse de publier sous 40 % de couverture', () => {
    render(<LaboratoirePage />);
    openTab('Score');
    change('Statut : Nom commercial', 'evaluated');
    expect(screen.getByText(/Nom commercial \(PROFILE_001\) : note à saisir/)).toBeInTheDocument();
    change('Note sur 100 : Nom commercial', '80');
    expect(screen.getByText('Couverture insuffisante : score non publié')).toBeInTheDocument();
    expect(screen.getByText(/1 critère sur 80 renseigné/)).toBeInTheDocument();
  });
});

describe('laboratoire : recommandations saisies', () => {
  it('déclenche le conseil d’une photo de profil absente', () => {
    render(<LaboratoirePage />);
    openTab('Recommandations');
    expect(screen.getByText('Aucun conseil déclenché')).toBeInTheDocument();
    change('Photo de profil présente', 'false');
    const card = cardOf('Photo de profil absente');
    expect(within(card).getByText('Photo de profil présente : non')).toBeInTheDocument();
  });
});
