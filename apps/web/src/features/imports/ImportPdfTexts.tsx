import { FileText } from 'lucide-react';
import { useId, useState } from 'react';
import { useServices } from '../../app/services';
import type { PdfTextsChoice } from '../../audit/draft';
import { Alert, Badge, Button, SelectField, TextArea, TextField } from '../../components/ui';
import { meanConfidence, OCR_ERROR_MESSAGES, OCR_LIMITS, OCR_LOW_CONFIDENCE, OcrError } from '../../imports/ocr';
import { PDF_ERROR_MESSAGES, PDF_LIMITS, PdfError, readPdfText } from '../../imports/pdf';
import { sha256Hex } from '../../imports/posts';

type Use = 'ignore' | 'bio' | 'caption';
type Block = { readonly text: string; readonly page: number; readonly confidence?: number };
type Loaded = {
  readonly name: string;
  readonly sha256: string;
  readonly origin: 'pdf' | 'ocr';
  readonly blocks: readonly Block[];
  readonly pages: number;
  readonly incomplete: boolean;
  readonly truncated: boolean;
  readonly confidence: number | null;
};

/** Captures lues par reconnaissance de texte (OCR, ADR-0044). */
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const isImage = (file: File) => IMAGE_TYPES.includes(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
const percent = (v: number) => `${Math.round(v)} %`;

/** Paragraphes affichés à la fois (les suivants sur demande). */
export const PDF_BLOCKS_PAGE = 50;

const USE_OPTIONS: readonly { value: Use; label: string }[] = [
  { value: 'ignore', label: 'Ne pas utiliser' },
  { value: 'bio', label: 'Bio du profil' },
  { value: 'caption', label: 'Légende d’une publication' },
];

/**
 * Textes d'un PDF textuel (ADR-0036) ou d'une capture d'écran lue par reconnaissance de texte (ADR-0044) : lus sur
 * l'appareil, choisis paragraphe par paragraphe (bio ou légendes), vérifiés et corrigés avant d'alimenter la saisie,
 * qui reste modifiable ensuite.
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
  const { ocr } = useServices();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'pdf' | 'ocr' | null>(null);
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
    if (isImage(file)) {
      setBusy('ocr');
      try {
        if (file.size > OCR_LIMITS.maxBytes) throw new OcrError('too_large');
        const bytes = new Uint8Array(await file.arrayBuffer());
        const read = await ocr.recognize(file, 1);
        if (read.length === 0) throw new OcrError('no_text');
        setLoaded({
          name: file.name,
          sha256: await sha256Hex(bytes),
          origin: 'ocr',
          blocks: read,
          pages: 1,
          incomplete: false,
          truncated: read.length >= OCR_LIMITS.maxBlocks,
          confidence: meanConfidence(read),
        });
      } catch (e) {
        setError(OCR_ERROR_MESSAGES[e instanceof OcrError ? e.kind : 'unreadable']);
      } finally {
        setBusy(null);
      }
      return;
    }
    setBusy('pdf');
    try {
      if (file.size > PDF_LIMITS.maxBytes) throw new PdfError('too_large');
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Rend la main au navigateur avant la lecture, synchrone (indicateur d'attente affiché).
      await new Promise((r) => setTimeout(r, 0));
      const text = readPdfText(bytes);
      setLoaded({
        name: file.name,
        sha256: await sha256Hex(bytes),
        origin: 'pdf',
        blocks: text.blocks,
        pages: text.pages,
        incomplete: text.incomplete,
        truncated: text.truncated,
        confidence: null,
      });
    } catch (e) {
      setError(e instanceof PdfError ? PDF_ERROR_MESSAGES[e.kind] : PDF_ERROR_MESSAGES.malformed);
    } finally {
      setBusy(null);
    }
  };

  const blocks = loaded?.blocks ?? [];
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
      origin: loaded.origin,
      confidence: loaded.confidence,
    });
    const parts = [
      bio.length > 0 ? 'la bio du profil' : null,
      captions.length > 0 ? `${captions.length} légende${captions.length > 1 ? 's' : ''}` : null,
    ];
    setDone(`Textes ajoutés à la saisie : ${parts.filter(Boolean).join(' et ')}. Ils restent modifiables ci-dessous.`);
    setUses({});
    setEdits({});
    setDates({});
    setChecked(false);
  };

  return (
    <section className="flex flex-col gap-4 rounded-button border border-border p-4" aria-labelledby={`${inputId}-title`}>
      <h3 id={`${inputId}-title`} className="flex items-center gap-2 font-semibold text-fg">
        <FileText aria-hidden className="size-5" /> Importer des textes : PDF ou capture d’écran
      </h3>
      <p className="text-secondary text-fg-muted">
        PDF textuel (document, plaquette, liste de légendes) ou capture d’écran (PNG, JPEG, WebP), 10 Mo au maximum. Le fichier est lu sur cet
        appareil et n’est pas envoyé ; le texte d’une capture est reconnu automatiquement et peut comporter des erreurs. Choisissez les paragraphes à
        utiliser comme bio ou comme légendes, puis vérifiez-les et corrigez-les si besoin. Les chiffres (abonnés, interactions) restent à saisir.
      </p>
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="font-medium text-fg">
          Fichier PDF ou capture
        </label>
        <input
          id={inputId}
          type="file"
          accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
          disabled={busy !== null}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void choose(file);
          }}
          className="text-fg file:mr-3 file:rounded-button file:border file:border-input file:bg-surface file:px-4 file:py-2 file:text-primary-fg"
        />
      </div>
      {busy === 'pdf' ? (
        <p role="status" className="text-fg-muted">
          Lecture du PDF…
        </p>
      ) : null}
      {busy === 'ocr' ? (
        <p role="status" className="text-fg-muted">
          Lecture du texte de l’image sur cet appareil… Au premier usage, le module de lecture (environ 2 Mo) est d’abord téléchargé.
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
            {loaded.name} ·{' '}
            {loaded.origin === 'ocr'
              ? `capture lue par reconnaissance de texte${loaded.confidence === null ? '' : `, confiance moyenne ${percent(loaded.confidence)}`}`
              : `${loaded.pages} page${loaded.pages > 1 ? 's' : ''}`}{' '}
            · {blocks.length} paragraphe{blocks.length > 1 ? 's' : ''}
          </p>
          {loaded.origin === 'ocr' ? (
            <Alert tone="warning" title="Texte reconnu automatiquement">
              Comparez chaque paragraphe retenu avec la capture : lettres, accents et ponctuation peuvent être mal lus.
            </Alert>
          ) : null}
          {loaded.incomplete ? (
            <Alert tone="warning" title="Lecture partielle">
              Une partie du texte n’a pas pu être lue (police ou contenu non pris en charge) : comparez avec le document.
            </Alert>
          ) : null}
          {loaded.truncated ? (
            <Alert tone="warning" title="Texte limité">
              {loaded.origin === 'ocr'
                ? `Seuls les ${OCR_LIMITS.maxBlocks} premiers paragraphes sont proposés.`
                : `Seuls les ${PDF_LIMITS.maxChars.toLocaleString('fr-FR')} premiers caractères sont proposés.`}
            </Alert>
          ) : null}
          <ol className="flex flex-col gap-3">
            {blocks.slice(0, shown).map((block, i) => {
              const use = uses[i] ?? 'ignore';
              return (
                <li key={i} className="flex flex-col gap-2 rounded-button border border-border p-3">
                  <span className="flex flex-wrap items-center gap-2 text-secondary text-fg-muted">
                    {block.confidence === undefined
                      ? `Paragraphe ${i + 1} · page ${block.page}`
                      : `Paragraphe ${i + 1} · confiance de lecture ${percent(block.confidence)}`}
                    {block.confidence !== undefined && block.confidence < OCR_LOW_CONFIDENCE ? (
                      <Badge tone="warning">À vérifier attentivement</Badge>
                    ) : null}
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
            Retenus : {bio.length > 0 ? `bio (${bio.length} paragraphe${bio.length > 1 ? 's' : ''})` : 'aucune bio'} · {captions.length} légende
            {captions.length > 1 ? 's' : ''}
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
