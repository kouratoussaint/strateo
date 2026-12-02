import { FileText } from 'lucide-react';
import { useId, useState } from 'react';
import type { PdfTextsChoice } from '../../audit/draft';
import { Alert, Button, SelectField, TextArea, TextField } from '../../components/ui';
import { PDF_ERROR_MESSAGES, PDF_LIMITS, PdfError, readPdfText, type PdfText } from '../../imports/pdf';
import { sha256Hex } from '../../imports/posts';

type Use = 'ignore' | 'bio' | 'caption';
type Loaded = { readonly name: string; readonly sha256: string; readonly text: PdfText };

/** Paragraphes affichés à la fois (les suivants sur demande). */
export const PDF_BLOCKS_PAGE = 50;

const USE_OPTIONS: readonly { value: Use; label: string }[] = [
  { value: 'ignore', label: 'Ne pas utiliser' },
  { value: 'bio', label: 'Bio du profil' },
  { value: 'caption', label: 'Légende d’une publication' },
];

/**
 * Textes d'un PDF textuel (ADR-0036) : lus sur l'appareil, choisis paragraphe par paragraphe (bio ou légendes),
 * vérifiés et corrigés avant d'alimenter la saisie, qui reste modifiable ensuite.
 */
export function ImportPdfTexts({
  periodStart,
  periodEnd,
  onUse,
}: {
  periodStart: string;
  periodEnd: string;
  onUse: (choice: PdfTextsChoice) => void;
}) {
  const inputId = useId();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uses, setUses] = useState<Readonly<Record<number, Use>>>({});
  const [edits, setEdits] = useState<Readonly<Record<number, string>>>({});
  const [dates, setDates] = useState<Readonly<Record<number, string>>>({});
  const [shown, setShown] = useState(PDF_BLOCKS_PAGE);
  const [checked, setChecked] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const choose = async (file: File | undefined) => {
    setLoaded(null);
    setError(null);
    setUses({});
    setEdits({});
    setDates({});
    setShown(PDF_BLOCKS_PAGE);
    setChecked(false);
    setDone(null);
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > PDF_LIMITS.maxBytes) throw new PdfError('too_large');
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Rend la main au navigateur avant la lecture, synchrone (indicateur d'attente affiché).
      await new Promise((r) => setTimeout(r, 0));
      const text = readPdfText(bytes);
      setLoaded({ name: file.name, sha256: await sha256Hex(bytes), text });
    } catch (e) {
      setError(e instanceof PdfError ? PDF_ERROR_MESSAGES[e.kind] : PDF_ERROR_MESSAGES.malformed);
    } finally {
      setBusy(false);
    }
  };

  const blocks = loaded?.text.blocks ?? [];
  const textOf = (i: number) => edits[i] ?? blocks[i]?.text ?? '';
  const indexes = (use: Use) =>
    Object.entries(uses)
      .filter(([, u]) => u === use)
      .map(([i]) => Number(i))
      .sort((a, b) => a - b);
  const bio = indexes('bio');
  const captions = indexes('caption');

  const apply = () => {
    if (!loaded) return;
    onUse({
      bio: bio.length > 0 ? bio.map(textOf).join('\n') : null,
      captions: captions.map((i) => ({ text: textOf(i), date: dates[i] ?? '' })),
      fileName: loaded.name,
      sha256: loaded.sha256,
    });
    const parts = [bio.length > 0 ? 'la bio du profil' : null, captions.length > 0 ? `${captions.length} légende${captions.length > 1 ? 's' : ''}` : null];
    setDone(`Textes ajoutés à la saisie : ${parts.filter(Boolean).join(' et ')}. Ils restent modifiables ci-dessous.`);
    setUses({});
    setEdits({});
    setDates({});
    setChecked(false);
  };

  return (
    <section className="flex flex-col gap-4 rounded-button border border-border p-4" aria-labelledby={`${inputId}-title`}>
      <h3 id={`${inputId}-title`} className="flex items-center gap-2 font-semibold text-fg">
        <FileText aria-hidden className="size-5" /> Importer des textes depuis un PDF
      </h3>
      <p className="text-secondary text-fg-muted">
        PDF textuel (document, plaquette, liste de légendes), 10 Mo au maximum. Le fichier est lu sur cet appareil et n’est pas envoyé. Choisissez
        les paragraphes à utiliser comme bio ou comme légendes, puis vérifiez-les et corrigez-les si besoin.
      </p>
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="font-medium text-fg">
          Fichier PDF
        </label>
        <input
          id={inputId}
          type="file"
          accept=".pdf,application/pdf"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void choose(file);
          }}
          className="text-fg file:mr-3 file:rounded-button file:border file:border-input file:bg-surface file:px-4 file:py-2 file:text-primary-fg"
        />
      </div>
      {busy ? (
        <p role="status" className="text-fg-muted">
          Lecture du PDF…
        </p>
      ) : null}
      {error ? (
        <Alert tone="danger" title="Lecture impossible">
          {error}
        </Alert>
      ) : null}
      {done ? (
        <Alert tone="success" title="Textes utilisés">
          {done}
        </Alert>
      ) : null}
      {loaded ? (
        <>
          <p className="text-fg">
            {loaded.name} · {loaded.text.pages} page{loaded.text.pages > 1 ? 's' : ''} · {blocks.length} paragraphe{blocks.length > 1 ? 's' : ''}
          </p>
          {loaded.text.incomplete ? (
            <Alert tone="warning" title="Lecture partielle">
              Une partie du texte n’a pas pu être lue (police ou contenu non pris en charge) : comparez avec le document.
            </Alert>
          ) : null}
          {loaded.text.truncated ? (
            <Alert tone="warning" title="Texte limité">
              Seuls les {PDF_LIMITS.maxChars.toLocaleString('fr-FR')} premiers caractères sont proposés.
            </Alert>
          ) : null}
          <ol className="flex flex-col gap-3">
            {blocks.slice(0, shown).map((block, i) => {
              const use = uses[i] ?? 'ignore';
              return (
                <li key={i} className="flex flex-col gap-2 rounded-button border border-border p-3">
                  <span className="text-secondary text-fg-muted">
                    Paragraphe {i + 1} · page {block.page}
                  </span>
                  {use === 'ignore' ? (
                    <p className="line-clamp-6 whitespace-pre-line break-words text-fg">{block.text}</p>
                  ) : (
                    <TextArea
                      label={`Texte du paragraphe ${i + 1}`}
                      rows={Math.min(8, Math.max(2, textOf(i).split('\n').length))}
                      value={textOf(i)}
                      onChange={(e) => {
                        setChecked(false);
                        setEdits({ ...edits, [i]: e.target.value });
                      }}
                    />
                  )}
                  {use === 'caption' ? (
                    <TextField
                      label={`Date de publication (paragraphe ${i + 1})`}
                      type="date"
                      min={periodStart}
                      max={periodEnd}
                      value={dates[i] ?? ''}
                      onChange={(e) => {
                        setChecked(false);
                        setDates({ ...dates, [i]: e.target.value });
                      }}
                      help="Sans date, la publication n’est pas analysée."
                    />
                  ) : null}
                  <SelectField
                    label={`Utilisation du paragraphe ${i + 1}`}
                    value={use}
                    onChange={(e) => {
                      setChecked(false);
                      setDone(null);
                      setUses({ ...uses, [i]: e.target.value as Use });
                    }}
                    options={USE_OPTIONS}
                  />
                </li>
              );
            })}
          </ol>
          {blocks.length > shown ? (
            <div>
              <Button variant="secondary" onClick={() => setShown(shown + PDF_BLOCKS_PAGE)}>
                Afficher les paragraphes suivants ({blocks.length - shown})
              </Button>
            </div>
          ) : null}
          <p className="text-fg" aria-live="polite">
            Retenus : {bio.length > 0 ? `bio (${bio.length} paragraphe${bio.length > 1 ? 's' : ''})` : 'aucune bio'} ·{' '}
            {captions.length} légende{captions.length > 1 ? 's' : ''}
          </p>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-(--st-primary)" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <span className="text-fg">J’ai vérifié les textes retenus</span>
          </label>
          <div>
            <Button disabled={!checked || bio.length + captions.length === 0} onClick={apply}>
              Utiliser les textes retenus
            </Button>
          </div>
        </>
      ) : null}
    </section>
  );
}
