import { exceedsImageLimits, readImageHeader } from '../../lib/image-header';
import { FileText } from 'lucide-react';
import { useId, useState } from 'react';
import { useServices } from '../../app/services';
import type { PdfTextsChoice } from '../../audit/draft';
import { Alert, Badge, Button, SelectField, TextArea, TextField } from '../../components/ui';
import { meanConfidence, OCR_ERROR_MESSAGES, OCR_LIMITS, OCR_LOW_CONFIDENCE, OcrError, type OcrBlock } from '../../imports/ocr';
import { pageImageFile } from '../../imports/page-image';
import { PDF_ERROR_MESSAGES, PDF_LIMITS, PDF_SCAN_LIMITS, PdfError, readPdfPageImages, readPdfText } from '../../imports/pdf';
import { sha256Hex } from '../../imports/posts';

type Use = 'ignore' | 'bio' | 'caption';
type Block = { readonly text: string; readonly page: number; readonly confidence?: number };
type Loaded = {
  readonly name: string;
  readonly sha256: string;
  readonly origin: 'pdf' | 'ocr' | 'pdf_ocr';
  readonly blocks: readonly Block[];
  readonly pages: number;
  readonly incomplete: boolean;
  readonly truncated: boolean;
  readonly confidence: number | null;
  /** PDF scanné : pages sans image lisible, pages au-delà de la limite (ADR-0047). */
  readonly missing?: readonly number[];
  readonly skipped?: number;
};

/** Messages propres aux PDF scannés (les autres reprennent ceux des captures). */
const SCAN_OCR_MESSAGES: Readonly<Record<OcrError['kind'], string>> = {
  ...OCR_ERROR_MESSAGES,
  unreadable: 'Les pages de ce PDF scanné n’ont pas pu être lues : utilisez des captures ou saisissez le texte.',
  no_text: 'Aucun texte n’a été reconnu dans les pages de ce PDF scanné.',
};

const pageList = (pages: readonly number[]) => (pages.length > 1 ? `Pages ${pages.slice(0, -1).join(', ')} et ${pages.at(-1)}` : `Page ${pages[0]}`);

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
 * Textes d'un PDF textuel (ADR-0036), d'une capture d'écran lue par reconnaissance de texte (ADR-0044) ou d'un PDF
 * scanné dont les pages sont lues de même (ADR-0047) : lus sur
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
  const [busy, setBusy] = useState<'pdf' | 'ocr' | 'scan' | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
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
        // Dimensions lues dans l'en-tête avant la lecture du texte (ADR-0052).
        const header = readImageHeader(bytes);
        if (header === null) throw new OcrError('unreadable');
        if (exceedsImageLimits(header)) throw new OcrError('too_large');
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
    let scanned: { bytes: Uint8Array; reason: 'no_text' | 'unreadable' } | null = null;
    try {
      if (file.size > PDF_LIMITS.maxBytes) throw new PdfError('too_large');
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Rend la main au navigateur avant la lecture, synchrone (indicateur d'attente affiché).
      await new Promise((r) => setTimeout(r, 0));
      try {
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
        // Aucun texte lisible : document scanné (parfois avec une couche de texte sans correspondance de caractères),
        // ses pages sont lues comme des images (ADR-0047).
        if (e instanceof PdfError && (e.kind === 'no_text' || e.kind === 'unreadable')) scanned = { bytes, reason: e.kind };
        else throw e;
      }
    } catch (e) {
      setError(e instanceof PdfError ? PDF_ERROR_MESSAGES[e.kind] : PDF_ERROR_MESSAGES.malformed);
    } finally {
      setBusy(null);
    }
    if (scanned) await readScanned(file.name, scanned.bytes, scanned.reason);
  };

  const readScanned = async (name: string, bytes: Uint8Array, reason: 'no_text' | 'unreadable') => {
    setBusy('scan');
    try {
      const scan = readPdfPageImages(bytes);
      const blocks: OcrBlock[] = [];
      const missing = [...scan.missing];
      for (const [i, image] of scan.images.entries()) {
        setProgress({ current: i + 1, total: scan.images.length });
        const page = pageImageFile(image);
        try {
          blocks.push(...(await ocr.recognize(new Blob([page.bytes as BlobPart], { type: page.type }), image.page)));
        } catch (e) {
          // Une page illisible n'empêche pas de lire les autres ; un module indisponible arrête tout.
          if (e instanceof OcrError && e.kind === 'unreadable') missing.push(image.page);
          else throw e;
        }
        if (blocks.length >= OCR_LIMITS.maxBlocks) break;
      }
      if (blocks.length === 0) throw new OcrError(missing.length === scan.pages - scan.skipped ? 'unreadable' : 'no_text');
      const kept = blocks.slice(0, OCR_LIMITS.maxBlocks);
      setLoaded({
        name,
        sha256: await sha256Hex(bytes),
        origin: 'pdf_ocr',
        blocks: kept,
        pages: scan.pages,
        incomplete: false,
        truncated: blocks.length >= OCR_LIMITS.maxBlocks,
        confidence: meanConfidence(kept),
        missing: missing.sort((a, b) => a - b),
        skipped: scan.skipped,
      });
    } catch (e) {
      // Sans image lisible, un texte non décodable garde son propre message.
      if (e instanceof PdfError) setError(PDF_ERROR_MESSAGES[e.kind === 'no_image' && reason === 'unreadable' ? 'unreadable' : e.kind]);
      else setError(SCAN_OCR_MESSAGES[e instanceof OcrError ? e.kind : 'unreadable']);
    } finally {
      setBusy(null);
      setProgress(null);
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
        PDF (document, plaquette, liste de légendes, y compris scanné) ou capture d’écran (PNG, JPEG, WebP), 10 Mo au maximum. Le fichier est lu sur
        cet appareil et n’est pas envoyé ; le texte d’une capture ou d’un PDF scanné ({PDF_SCAN_LIMITS.maxPages} premières pages) est reconnu
        automatiquement et peut comporter des erreurs. Choisissez les paragraphes à utiliser comme bio ou comme légendes, puis vérifiez-les et
        corrigez-les si besoin. Les chiffres (abonnés, interactions) restent à saisir.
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
      {busy === 'scan' ? (
        <p role="status" className="text-fg-muted">
          PDF scanné : lecture du texte {progress ? `de la page ${progress.current} sur ${progress.total} ` : ''}sur cet appareil… Au premier usage,
          le module de lecture (environ 2 Mo) est d’abord téléchargé.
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
              : loaded.origin === 'pdf_ocr'
                ? `PDF scanné de ${loaded.pages} page${loaded.pages > 1 ? 's' : ''}, lu par reconnaissance de texte${
                    loaded.confidence === null ? '' : `, confiance moyenne ${percent(loaded.confidence)}`
                  }`
                : `${loaded.pages} page${loaded.pages > 1 ? 's' : ''}`}{' '}
            · {blocks.length} paragraphe{blocks.length > 1 ? 's' : ''}
          </p>
          {loaded.origin !== 'pdf' ? (
            <Alert tone="warning" title="Texte reconnu automatiquement">
              Comparez chaque paragraphe retenu avec {loaded.origin === 'ocr' ? 'la capture' : 'le document'} : lettres, accents et ponctuation
              peuvent être mal lus.
            </Alert>
          ) : null}
          {loaded.missing && loaded.missing.length > 0 ? (
            <Alert tone="warning" title="Pages non lues">
              {pageList(loaded.missing)} : pas d’image lisible (compression non prise en charge ou image illisible). Saisissez leur texte si besoin.
            </Alert>
          ) : null}
          {loaded.skipped ? (
            <Alert tone="warning" title="Pages limitées">
              Seules les {PDF_SCAN_LIMITS.maxPages} premières pages sont lues ({loaded.skipped} page{loaded.skipped > 1 ? 's' : ''} non lue
              {loaded.skipped > 1 ? 's' : ''}) : importez la suite dans un autre fichier si besoin.
            </Alert>
          ) : null}
          {loaded.incomplete ? (
            <Alert tone="warning" title="Lecture partielle">
              Une partie du texte n’a pas pu être lue (police ou contenu non pris en charge) : comparez avec le document.
            </Alert>
          ) : null}
          {loaded.truncated ? (
            <Alert tone="warning" title="Texte limité">
              {loaded.origin !== 'pdf'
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
                      : loaded.origin === 'pdf_ocr'
                        ? `Paragraphe ${i + 1} · page ${block.page} · confiance de lecture ${percent(block.confidence)}`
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
