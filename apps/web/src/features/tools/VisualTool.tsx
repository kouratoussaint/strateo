import { analyzeImage, DEFAULT_BRAND_DELTA_E, VisualInputError, type ImageAnalysis } from '@strateo/visual-engine';
import { ImageUp } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useServices } from '../../app/services';
import { StatGrid } from '../../components/stats';
import { Alert, Badge, Button, LoadingState } from '../../components/ui';
import { ImageDecodeError } from '../../lab/decode-image';
import { formatNumber, formatWithUnit } from '../../lab/format';
import { ORIENTATION_LABELS } from '../../lab/labels';
import { BrandColorsPicker } from './BrandColorsPicker';

type State =
  | { readonly kind: 'idle' }
  | { readonly kind: 'busy' }
  | { readonly kind: 'done'; readonly name: string; readonly analysis: ImageAnalysis }
  | { readonly kind: 'error'; readonly message: string };

/** Outil visuel : mesures objectives d'une image, sur l'appareil, sans jugement esthétique (moteur visuel). */
export function VisualTool() {
  const { imageDecoder } = useServices();
  const inputId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [brand, setBrand] = useState<readonly string[]>([]);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [preview, setPreview] = useState<string | null>(null);

  // Aperçu local : adresse libérée au changement d'image et en quittant l'outil.
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  const choose = (next: File | null) => {
    setFile(next);
    setState({ kind: 'idle' });
    setPreview(next && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(next) : null);
  };

  const run = async () => {
    if (!file) return;
    setState({ kind: 'busy' });
    try {
      const image = await imageDecoder(file);
      const analysis = analyzeImage(image, brand.length > 0 ? { brandColors: brand } : {});
      setState({ kind: 'done', name: file.name, analysis });
    } catch (e) {
      setState({
        kind: 'error',
        message: e instanceof ImageDecodeError ? e.message : e instanceof VisualInputError ? 'Image refusée par l’analyse.' : 'Analyse impossible.',
      });
    }
  };

  const a = state.kind === 'done' ? state.analysis : null;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="font-medium text-fg">
          Image à analyser
        </label>
        <input
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
          className="text-fg file:mr-3 file:rounded-button file:border file:border-input file:bg-surface file:px-4 file:py-2 file:text-primary-fg"
        />
        <p className="text-secondary text-fg-muted">L’image est lue sur cet appareil ; elle n’est ni envoyée ni enregistrée.</p>
      </div>
      <BrandColorsPicker onChange={setBrand} />
      <div>
        <Button icon={<ImageUp aria-hidden className="size-5" />} disabled={!file} loading={state.kind === 'busy'} onClick={() => void run()}>
          Analyser l’image
        </Button>
      </div>
      {state.kind === 'busy' ? <LoadingState label="Analyse de l’image…" /> : null}
      {state.kind === 'error' ? (
        <Alert tone="danger" title="Image non analysée">
          {state.message}
        </Alert>
      ) : null}
      {a ? (
        <section aria-label="Résultats de l’analyse de l’image" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start gap-4">
            {preview ? <img src={preview} alt={`Aperçu de ${state.kind === 'done' ? state.name : ''}`} className="h-28 w-auto max-w-40 rounded-button border border-border object-contain" /> : null}
            <p className="text-fg">
              {a.width} × {a.height} px · {ORIENTATION_LABELS[a.orientation]} · rapport {formatNumber(a.aspectRatio)}
            </p>
          </div>
          <p className="text-secondary text-fg-muted">Mesures objectives, sans jugement esthétique.</p>
          <StatGrid
            items={[
              { label: 'Luminance moyenne', value: formatNumber(a.meanLuminance), hint: 'Sur 100 (0 : noir, 100 : blanc).' },
              { label: 'Contraste global', value: formatNumber(a.rmsContrast), hint: 'Écart type de la luminance.' },
              { label: 'Zones noires écrêtées', value: formatWithUnit(a.darkClipping, 'percent') },
              { label: 'Zones blanches écrêtées', value: formatWithUnit(a.lightClipping, 'percent') },
              { label: 'Netteté', value: formatNumber(a.sharpness), hint: a.sharpness === null ? 'Image trop petite pour cette mesure.' : 'Variance du laplacien.' },
              { label: 'Transparence', value: formatWithUnit(a.transparentShare, 'percent') },
              {
                label: 'Proche des couleurs de marque',
                value: formatWithUnit(a.brandCoverage, 'percent'),
                hint: a.brandCoverage === null ? 'Aucune couleur de marque choisie.' : `Part de la palette à ΔE2000 ≤ ${DEFAULT_BRAND_DELTA_E}.`,
              },
            ]}
          />
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold text-fg">Palette dominante</h3>
            <ul className="flex flex-wrap gap-3">
              {a.palette.map((c) => (
                <li key={c.hex} className="flex items-center gap-2">
                  <span aria-hidden className="size-6 rounded-sm border border-border" style={{ backgroundColor: c.hex }} />
                  <span className="font-mono text-secondary text-fg">
                    {c.hex} · {formatWithUnit(c.share, 'percent')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold text-fg">Formats recommandés correspondants</h3>
            {a.formats.length === 0 ? (
              <p className="text-fg-muted">Aucun format recommandé n’a ces proportions.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {a.formats.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-2">
                    <Badge tone={f.meetsRecommendedSize ? 'success' : 'warning'}>{f.meetsRecommendedSize ? 'Taille atteinte' : 'Plus petite que recommandé'}</Badge>
                    <span className="text-fg">
                      {f.platform} · {f.usage}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
