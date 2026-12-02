import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeServices, onboard } from '../../test/fakes';
import { renderApp } from '../../test/render-app';

const label = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\*)?$`);
const type = (text: string, value: string) => fireEvent.change(screen.getByLabelText(label(text)), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

const CSV = [
  'Date;Type de publication;Description;Mentions J’aime;Commentaires;Partages;Couverture',
  '03/11/2026 14:05;Photo;Nouveau pagne disponible;120;8;3;5 000',
  '20/11/2026 09:30;Carrousel;Promo de fin de mois;1,234;2;;800',
  '15/10/2026;Photo;Hors période;1;1;1;1',
].join('\r\n');

function setup() {
  const ctx = fakeServices();
  const account = ctx.auth.addAccount('awa@exemple.bf', 'Motdepasse1', { displayName: 'Awa' });
  onboard(ctx, account, 'business', { name: 'Maison Lysa' });
  ctx.auth.signInAs(account);
  const ws = ctx.workspaces.rows[0];
  if (!ws) throw new Error('espace absent');
  return { ...ctx, ws };
}

async function openPostsStep(wsId: string, services: ReturnType<typeof setup>['services']) {
  const view = renderApp(`/espaces/${wsId}/audits/nouveau`, services);
  await screen.findByRole('heading', { level: 1, name: 'Nouvel audit' });
  type('Début de la période', '2026-11-01');
  type('Fin de la période', '2026-11-30');
  click('Continuer');
  await screen.findByRole('heading', { level: 2, name: 'Profil' });
  return view;
}

const upload = (content: string | Uint8Array, name: string) =>
  fireEvent.change(screen.getByLabelText('Fichier d’export'), { target: { files: [new File([content as BlobPart], name)] } });

describe('import d’un export de publications', () => {
  it('lecture sur l’appareil, correspondance, aperçu, N/D, confirmation puis audit enregistré avec la source', async () => {
    const { services, ws, audits } = setup();
    const { container } = await openPostsStep(ws.id, services);
    upload(CSV, 'publications-novembre.csv');
    expect(await screen.findByText(/publications-novembre\.csv · CSV, séparateur point-virgule · 3 lignes/)).toBeInTheDocument();
    const section = screen.getByRole('region', { name: 'Importer un export de publications' });
    expect(within(section).getByLabelText(label('Date de publication'))).toHaveValue('0');
    expect(within(section).getByLabelText(label('Réactions'))).toHaveValue('3');
    expect(within(section).getByText(/dans la période de l’audit/)).toHaveTextContent('2 publications dans la période de l’audit');
    expect(within(section).getByText('1 ligne(s) hors de la période, écartée(s)')).toBeInTheDocument();
    expect(within(section).getByText('Ligne 3, réactions : « 1,234 »')).toBeInTheDocument();
    const preview = within(section).getByRole('table', { name: 'Aperçu des publications importées' });
    expect(within(preview).getAllByRole('row')).toHaveLength(3);
    expect(within(preview).getAllByText('N/D').length).toBeGreaterThan(0);
    expect(await axeViolations(container)).toEqual([]);

    const use = within(section).getByRole('button', { name: 'Utiliser 2 publications' });
    expect(use).toBeDisabled();
    fireEvent.click(within(section).getByRole('checkbox', { name: 'Ce fichier contient toutes les publications de la période' }));
    fireEvent.click(within(section).getByRole('checkbox', { name: 'J’ai vérifié les valeurs extraites' }));
    fireEvent.click(use);

    expect(screen.getByRole('heading', { level: 3, name: 'Publication 2' })).toBeInTheDocument();
    expect(screen.getByLabelText(label('Date (publication 1)'))).toHaveValue('2026-11-03');
    expect(screen.getByLabelText(label('Heure (publication 1)'))).toHaveValue('14:05');
    expect(screen.getByLabelText(label('Réactions (publication 2)'))).toHaveValue('');
    expect(screen.getByLabelText(label('Portée (publication 1)'))).toHaveValue('5000');

    click('Vérifier');
    fireEvent.click(await screen.findByRole('checkbox', { name: /sources que j’ai le droit d’utiliser/ }));
    click('Analyser');
    await screen.findByText('Étape 4 sur 4');
    click('Enregistrer l’audit');
    await screen.findByRole('heading', { level: 1, name: 'Audit complet' });
    const payload = audits.saveCalls[0] as { sources: { provenance: string; kind: string }[]; evidence: { evidence_source: string }[] };
    const src = payload.sources.find((s) => s.provenance.startsWith('2 publication(s)'));
    expect(src?.provenance).toMatch(/liste complète de la période \(export « publications-novembre\.csv », empreinte SHA-256 [0-9a-f]{12}\)$/);
    expect(src?.kind).toBe('import');
    expect(payload.evidence.some((e) => e.evidence_source === 'export')).toBe(true);
  });

  it('publications importées puis modifiées : source « saisie », trace du fichier conservée', async () => {
    const { services, ws, audits } = setup();
    await openPostsStep(ws.id, services);
    upload(CSV, 'export.csv');
    const section = await screen.findByRole('region', { name: 'Importer un export de publications' });
    fireEvent.click(await within(section).findByRole('checkbox', { name: 'J’ai vérifié les valeurs extraites' }));
    fireEvent.click(within(section).getByRole('button', { name: 'Utiliser 2 publications' }));
    type('Réactions (publication 2)', '1234');
    click('Vérifier');
    fireEvent.click(await screen.findByRole('checkbox', { name: /sources que j’ai le droit d’utiliser/ }));
    click('Analyser');
    await screen.findByText('Étape 4 sur 4');
    click('Enregistrer l’audit');
    await waitFor(() => expect(audits.saveCalls).toHaveLength(1));
    const payload = audits.saveCalls[0] as { sources: { provenance: string; kind: string }[] };
    const src = payload.sources.find((s) => s.provenance.startsWith('2 publication(s)'));
    expect(src?.provenance).toMatch(/échantillon de la période \(export « export\.csv », empreinte SHA-256 [0-9a-f]{12}, puis modifié à la saisie\)$/);
    expect(src?.kind).toBe('manual_entry');
  });

  it('fichiers refusés : format, taille, contenu illisible ; colonne de date requise', async () => {
    const { services, ws } = setup();
    await openPostsStep(ws.id, services);
    upload('%PDF-1.7', 'rapport.pdf');
    expect(await screen.findByText('Format non pris en charge : utilisez un fichier CSV ou XLSX (Excel).')).toBeInTheDocument();
    upload(new Uint8Array([0x50, 0x4b, 3, 4, 9, 9]), 'classeur.xlsx');
    expect(await screen.findByText('Le fichier est illisible ou endommagé.')).toBeInTheDocument();
    upload('Identifiant;J’aime\n1;5', 'sans-date.csv');
    expect(await screen.findByText('Colonne de date requise')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(label('Date de publication')), { target: { value: '0' } });
    expect(await screen.findByText(/dans la période de l’audit/)).toHaveTextContent('0 publication dans la période de l’audit');
    expect(screen.getByText('1 ligne(s) sans date lisible, écartée(s)')).toBeInTheDocument();
    expect(screen.getByText('Ligne 2, date de publication : « 1 »')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Utiliser 0 publication' })).toBeDisabled();
  });
});
