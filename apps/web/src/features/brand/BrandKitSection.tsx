import { Palette, Plus, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Alert, Button, Card, ErrorState, Skeleton, TextArea, TextField } from '../../components/ui';
import { IconTile } from '../../components/visual';
import { BRAND_NAME_MAX, BRAND_NOTES_MAX, EMPTY_BRAND_KIT, FONTS_MAX, PALETTE_MAX, parseFonts, type BrandKit } from '../../data/brand';
import { dataErrorMessage } from '../../data/messages';
import { useBrandKit, useSaveBrandKit, useSetKitLogo } from '../../data/useBrand';
import { LogoPicker } from './LogoPicker';

function Section({ children }: { children: ReactNode }) {
  return (
    <Card id="marque" className="flex scroll-mt-24 flex-col gap-4 p-6">
      <div className="flex items-start gap-3">
        <IconTile icon={Palette} tone="pink" />
        <div className="flex flex-col gap-1">
          <h2 className="text-h3 font-semibold text-fg">Kit de marque</h2>
          <p className="text-secondary text-fg-muted">Logo, couleurs, polices et règles d’usage ; le logo figure sur les rapports PDF de cet espace.</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

/** Nom de marque, palette, polices et notes : formulaire local, enregistré d'un bloc. */
function KitForm({ kit, workspaceId }: { kit: BrandKit; workspaceId: string }) {
  const save = useSaveBrandKit(workspaceId);
  const [palette, setPalette] = useState<string[]>([...kit.palette]);
  const [candidate, setCandidate] = useState('#041B3D');
  const [fonts, setFonts] = useState(kit.fonts.join(', '));
  const [notes, setNotes] = useState(kit.notes ?? '');
  const [brandName, setBrandName] = useState(kit.brandName ?? '');
  const parsedFonts = parseFonts(fonts);
  const tooManyFonts = parsedFonts.length > FONTS_MAX;
  const add = () => {
    const color = candidate.toUpperCase();
    if (palette.length < PALETTE_MAX && !palette.includes(color)) setPalette([...palette, color]);
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (tooManyFonts) return;
        save.mutate({
          brandName: brandName.trim() === '' ? null : brandName.trim().replace(/\s+/g, ' '),
          palette,
          fonts: parsedFonts,
          notes: notes.trim() === '' ? null : notes.trim(),
        });
      }}
    >
      <TextField
        label="Nom de la marque"
        help="Tel qu’il doit apparaître sur les réseaux. L’audit vérifie que le nom du profil est identique."
        value={brandName}
        maxLength={BRAND_NAME_MAX}
        onChange={(e) => setBrandName(e.target.value)}
      />
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-medium text-fg">Couleurs ({palette.length} sur {PALETTE_MAX} au plus)</legend>
        {palette.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {palette.map((c) => (
              <li key={c} className="flex items-center gap-2 rounded-button border border-border py-1 pr-1 pl-2">
                <span aria-hidden className="size-6 rounded-sm border border-border" style={{ backgroundColor: c }} />
                <span className="font-mono text-secondary text-fg">{c}</span>
                <Button type="button" variant="ghost" size="sm" aria-label={`Retirer la couleur ${c}`} onClick={() => setPalette(palette.filter((x) => x !== c))}>
                  <X aria-hidden className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted">Aucune couleur.</p>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg">Nouvelle couleur</span>
            <input
              type="color"
              value={candidate}
              onChange={(e) => setCandidate(e.target.value)}
              className="h-(--st-size-touch-min) w-16 cursor-pointer rounded-button border border-input bg-surface"
            />
          </label>
          <Button type="button" variant="secondary" icon={<Plus aria-hidden className="size-5" />} disabled={palette.length >= PALETTE_MAX} onClick={add}>
            Ajouter {candidate.toUpperCase()}
          </Button>
        </div>
      </fieldset>
      <TextField
        label="Polices"
        help={`Noms séparés par des virgules, ${FONTS_MAX} au plus (ex. : Inter, Playfair Display).`}
        value={fonts}
        maxLength={600}
        error={tooManyFonts ? `${FONTS_MAX} polices au plus.` : undefined}
        onChange={(e) => setFonts(e.target.value)}
      />
      <TextArea
        label="Notes"
        help="Ton, règles d’usage du logo, éléments à éviter."
        value={notes}
        maxLength={BRAND_NOTES_MAX}
        rows={3}
        onChange={(e) => setNotes(e.target.value)}
      />
      {save.isError ? (
        <Alert tone="danger" title="Enregistrement impossible">
          {dataErrorMessage(save.error)}
        </Alert>
      ) : null}
      {save.isSuccess ? <Alert tone="success" title="Kit de marque enregistré" /> : null}
      <div>
        <Button type="submit" loading={save.isPending} disabled={tooManyFonts}>
          Enregistrer le kit de marque
        </Button>
      </div>
    </form>
  );
}

function ReadOnlyKit({ kit }: { kit: BrandKit }) {
  return (
    <dl className="flex flex-col gap-2">
      <dt className="text-secondary text-fg-muted">Nom de la marque</dt>
      <dd className="text-fg">{kit.brandName ?? 'Non renseigné'}</dd>
      <dt className="text-secondary text-fg-muted">Couleurs</dt>
      <dd className="flex flex-wrap gap-2">
        {kit.palette.length > 0
          ? kit.palette.map((c) => (
              <span key={c} className="flex items-center gap-2">
                <span aria-hidden className="size-5 rounded-sm border border-border" style={{ backgroundColor: c }} />
                <span className="font-mono text-secondary text-fg">{c}</span>
              </span>
            ))
          : 'Non renseignées'}
      </dd>
      <dt className="text-secondary text-fg-muted">Polices</dt>
      <dd className="text-fg">{kit.fonts.length > 0 ? kit.fonts.join(', ') : 'Non renseignées'}</dd>
      <dt className="text-secondary text-fg-muted">Notes</dt>
      <dd className="whitespace-pre-line text-fg">{kit.notes ?? 'Non renseignées'}</dd>
    </dl>
  );
}

/** Kit de marque d'un espace (ADR-0033) : modifiable par le propriétaire et le manager, visible des membres. */
export function BrandKitSection({ workspaceId, workspaceName, editable }: { workspaceId: string; workspaceName: string; editable: boolean }) {
  const kit = useBrandKit(workspaceId);
  const setLogo = useSetKitLogo(workspaceId);
  if (kit.isPending) {
    return (
      <Section>
        <Skeleton className="h-28 w-full" />
      </Section>
    );
  }
  if (kit.isLoadingError) {
    return (
      <Section>
        <ErrorState titleAs="h3" title="Kit de marque indisponible" description={dataErrorMessage(kit.error)} onRetry={() => void kit.refetch()} />
      </Section>
    );
  }
  const current = kit.data ?? EMPTY_BRAND_KIT;
  return (
    <Section>
      <LogoPicker
        label="Choisir le logo du client"
        alt={`Logo de ${workspaceName}`}
        logo={current.logo}
        editable={editable}
        busy={setLogo.isPending}
        error={setLogo.error}
        onChange={(logo) => setLogo.mutate(logo)}
      />
      {editable ? <KitForm kit={current} workspaceId={workspaceId} /> : <ReadOnlyKit kit={current} />}
    </Section>
  );
}
