import {
  analyzeImage,
  DEFAULT_BRAND_DELTA_E,
  parseHex,
  VisualInputError,
  type ImageAnalysis,
} from '@strateo/visual-engine';
import { ImageUp } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Alert, Badge, Button, Card, CardTitle, LoadingState, TextField } from '../../components/ui';
import { decodeImageInBrowser, ImageDecodeError, type ImageDecoder } from '../../lab/decode-image';
import { factsFromImages, type DerivedFact } from '../../lab/facts';
import { formatNumber, formatWithUnit } from '../../lab/format';
import { ORIENTATION_LABELS } from '../../lab/labels';
import { parseList } from '../../lab/parse';
import { DerivedFactsNote, StatGrid } from './controls';

export const MAX_LAB_IMAGES = 20;

interface ImageResult {
  readonly name: string;
  readonly url: string | null;
  readonly analysis: ImageAnalysis | null;
  readonly error: string | null;
}

const canPreview = () => typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
/** Rend la main au navigateur entre deux images (l'analyse est synchrone). */
const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function ImageCard({ r }: { r: ImageResult }) {
  const a = r.analysis;
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-4">
        {r.url ? (
          <img src={r.url} alt={`Aperçu de ${r.name}`} className="h-28 w-auto max-w-40 rounded-button border border-border object-contain" />
        ) : null}
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="break-all">{r.name}</CardTitle>
          {a ? (
            <p className="text-secondary text-fg-muted">
              {a.width} × {a.height} px · {ORIENTATION_LABELS[a.orientation]} · {formatNumber(a.megapixels)} Mpx · rapport{' '}
              {formatNumber(a.aspectRatio)}
            </p>
          ) : null}
        </div>
      </div>
      {r.error ? (
        <Alert tone="danger" title="Image non analysée">
          {r.error}
        </Alert>
      ) : null}
      {a ? (
        <>
          <StatGrid
            items={[
              { label: 'Luminance moyenne', value: formatNumber(a.meanLuminance), hint: 'Luminance relative WCAG × 100.' },
              { label: 'Contraste global (RMS)', value: formatNumber(a.rmsContrast) },
              { label: 'Pixels écrêtés sombres', value: formatWithUnit(a.darkClipping, 'percent') },
              { label: 'Pixels écrêtés clairs', value: formatWithUnit(a.lightClipping, 'percent') },
              {
                label: 'Netteté',
                value: formatNumber(a.sharpness),
                hint: a.sharpness === null ? 'Image trop petite pour cette mesure.' : 'Variance du laplacien.',
              },
              { label: 'Colorimétrie', value: formatNumber(a.colorfulness), hint: 'Indice de Hasler et Süsstrunk.' },
              { label: 'Transparence', value: formatWithUnit(a.transparentShare, 'percent') },
              {
                label: 'Proche des couleurs de marque',
                value: formatWithUnit(a.brandCoverage, 'percent'),
                hint: a.brandCoverage === null ? 'Aucune couleur de marque fournie.' : `Part de la palette à ΔE2000 ≤ ${DEFAULT_BRAND_DELTA_E}.`,
              },
            ]}
          />
          <div className="flex flex-col gap-2">
            <p className="text-secondary font-medium text-fg">Palette dominante</p>
            <ul className="flex flex-wrap gap-3">
              {a.palette.map((c) => {
                const match = a.brandMatches?.find((m) => m.hex === c.hex);
                return (
                  <li key={c.hex} className="flex items-center gap-2 rounded-button border border-border p-2">
                    <span aria-hidden className="size-8 rounded-button border border-border" style={{ background: c.hex }} />
                    <span className="text-secondary">
                      <span className="font-semibold text-fg">{c.hex}</span> · {formatWithUnit(c.share, 'percent')}
                      {match ? (
                        <span className="block text-fg-muted">
                          ΔE {formatNumber(match.deltaE)} avec {match.nearestBrand}
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-secondary font-medium text-fg">Formats recommandés compatibles</p>
            {a.formats.length === 0 ? (
              <p className="text-secondary text-fg-muted">Aucun format recommandé ne correspond à ces proportions.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {a.formats.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-2 text-secondary">
                    <span className="text-fg">
                      {f.platform} — {f.usage}
                    </span>
                    <Badge tone={f.meetsRecommendedSize ? 'success' : 'warning'}>
                      {f.meetsRecommendedSize ? 'Taille recommandée atteinte' : 'Sous la taille recommandée'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </Card>
  );
}

/** Moteur visuel : mesures objectives d'images, sans appréciation esthétique ni jugement sur les personnes. */
export function ImageLab({
  onDerived,
  decode = decodeImageInBrowser,
}: {
  onDerived: (facts: DerivedFact[]) => void;
  decode?: ImageDecoder;
}) {
  const fileId = useId();
  const [files, setFiles] = useState<File[]>([]);
  const [brand, setBrand] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [brandError, setBrandError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<ImageResult[]>([]);
  const [facts, setFacts] = useState<DerivedFact[]>([]);

  useEffect(
    () => () => {
      for (const r of results) if (r.url) URL.revokeObjectURL(r.url);
    },
    [results],
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const brandColors = parseList(brand);
    const invalid = brandColors.filter((c) => {
      try {
        parseHex(c);
        return false;
      } catch {
        return true;
      }
    });
    setBrandError(invalid.length > 0 ? `Couleur non reconnue : ${invalid.join(', ')}. Format attendu : #1E6BFF.` : null);
    if (files.length === 0) {
      setError('Choisissez au moins une image.');
      return;
    }
    if (files.length > MAX_LAB_IMAGES) {
      setError(`${MAX_LAB_IMAGES} images au plus par analyse.`);
      return;
    }
    if (invalid.length > 0) return;
    setError(null);
    setBusy(true);
    const out: ImageResult[] = [];
    for (const file of files) {
      await yieldToBrowser();
      const url = canPreview() ? URL.createObjectURL(file) : null;
      try {
        const image = await decode(file);
        out.push({ name: file.name, url, analysis: analyzeImage(image, { brandColors }), error: null });
      } catch (e) {
        const known = e instanceof ImageDecodeError || e instanceof VisualInputError;
        out.push({
          name: file.name,
          url,
          analysis: null,
          error: known ? e.message : 'Erreur inattendue pendant la mesure de cette image.',
        });
      }
    }
    const derived = factsFromImages(out.flatMap((r) => (r.analysis ? [r.analysis] : [])));
    setResults(out);
    setFacts(derived);
    setBusy(false);
    onDerived(derived);
  };

  return (
    <>
      <Card>
        <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <div className="flex flex-col gap-2">
            <label htmlFor={fileId} className="text-secondary font-medium text-fg">
              Images à analyser
            </label>
            <input
              id={fileId}
              type="file"
              accept="image/*"
              multiple
              aria-describedby={`${fileId}-aide`}
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              className="text-body text-fg file:mr-4 file:h-(--st-size-touch-min) file:rounded-button file:border file:border-input file:bg-surface file:px-4 file:font-semibold file:text-primary-fg"
            />
            <p id={`${fileId}-aide`} className="text-secondary text-fg-muted">
              JPEG, PNG ou WebP, {MAX_LAB_IMAGES} images au plus. Les images restent sur cet appareil : rien n’est envoyé.
            </p>
          </div>
          <TextField
            label="Couleurs de marque (facultatif)"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            error={brandError}
            help="Codes hexadécimaux séparés par des virgules, par exemple : #0B1F3A, #1E6BFF"
          />
          {error ? (
            <Alert tone="danger" title="Analyse impossible">
              {error}
            </Alert>
          ) : null}
          <div>
            <Button type="submit" loading={busy} icon={<ImageUp aria-hidden className="size-5" />}>
              Analyser les images
            </Button>
          </div>
        </form>
      </Card>

      {busy ? <LoadingState label="Décodage et mesure des images…" /> : null}
      {!busy && results.length > 0 ? (
        <section aria-label="Résultats de l’analyse des images" className="flex flex-col gap-6">
          <p className="text-secondary text-fg-muted">
            Mesures objectives seulement : aucune appréciation esthétique, aucun jugement sur les personnes représentées.
          </p>
          {results.map((r, i) => (
            <ImageCard key={`${r.name}-${i}`} r={r} />
          ))}
          <DerivedFactsNote facts={facts} />
        </section>
      ) : null}
    </>
  );
}
