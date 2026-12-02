import { Crop } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Alert, Button, TextField } from '../../components/ui';
import { ImageDecodeError, type ImageDecoder } from '../../lab/decode-image';
import {
  measureTextRegion,
  parseRectFields,
  RECT_FIELDS,
  RECT_LABELS,
  rectToFields,
  TextRegionError,
  type PercentRect,
  type RectFields,
  type TextRegionDraft,
} from '../../audit/text-regions';

const EMPTY: RectFields = { left: '', top: '', width: '', height: '' };

let regionSeq = 0;

/**
 * Indication d'une zone de texte sur un visuel (ADR-0043) : tracé sur l'aperçu (souris, doigt, stylet) ou saisie de
 * la position et de la taille au clavier, puis mesure du contraste sur l'appareil. Le fichier ne quitte pas l'appareil.
 */
export function TextRegionEditor({
  file,
  name,
  decode,
  onMeasured,
  onCancel,
}: {
  file: File;
  name: string;
  decode: ImageDecoder;
  onMeasured: (region: TextRegionDraft) => void;
  onCancel: () => void;
}) {
  const [fields, setFields] = useState<RectFields>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    // jsdom (tests) ne connaît pas createObjectURL : l'aperçu est alors absent, la saisie au clavier reste possible.
    if (typeof URL.createObjectURL !== 'function') return;
    const u = URL.createObjectURL(file);
    // URL d'objet créée et révoquée avec le fichier (ressource du navigateur, pas un état dérivé).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const parsed = parseRectFields(fields);
  const shown: PercentRect | null = 'rect' in parsed ? parsed.rect : null;

  const point = (e: ReactPointerEvent) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return null;
    const clamp = (v: number) => Math.min(100, Math.max(0, v));
    return { x: clamp(((e.clientX - box.left) / box.width) * 100), y: clamp(((e.clientY - box.top) / box.height) * 100) };
  };
  const drag = (e: ReactPointerEvent) => {
    const from = start.current;
    const to = point(e);
    if (!from || !to) return;
    setFields(
      rectToFields({
        left: Math.min(from.x, to.x),
        top: Math.min(from.y, to.y),
        width: Math.abs(to.x - from.x),
        height: Math.abs(to.y - from.y),
      }),
    );
  };

  const measure = async () => {
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const image = await decode(file);
      onMeasured(measureTextRegion(image, parsed.rect, `zone-${++regionSeq}`));
    } catch (e) {
      setError(e instanceof TextRegionError || e instanceof ImageDecodeError ? e.message : 'Cette zone n’a pas pu être mesurée.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-button border border-border bg-background p-3">
      <p className="text-secondary text-fg">
        Encadrez au plus près un bloc de texte (titre, prix, slogan) : tracez-le sur l’aperçu ou indiquez sa position et sa taille en pourcentage de
        l’image. Une zone qui déborde sur un fond varié fausse la mesure.
      </p>
      {url ? (
        <div
          ref={frame}
          className="relative inline-block max-w-full cursor-crosshair touch-none self-start select-none"
          onPointerDown={(e) => {
            const p = point(e);
            if (!p) return;
            start.current = p;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (start.current) drag(e);
          }}
          onPointerUp={(e) => {
            drag(e);
            start.current = null;
          }}
        >
          <img src={url} alt={`Aperçu de « ${name} »`} draggable={false} className="block max-h-80 w-auto max-w-full" />
          {shown ? (
            <span
              aria-hidden
              className="pointer-events-none absolute border-2 border-primary-fg bg-primary/20"
              style={{ left: `${shown.left}%`, top: `${shown.top}%`, width: `${shown.width}%`, height: `${shown.height}%` }}
            />
          ) : null}
        </div>
      ) : null}
      <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <legend className="mb-2 text-secondary font-medium text-fg">Zone de texte sur « {name} »</legend>
        {RECT_FIELDS.map((k) => (
          <TextField
            key={k}
            label={RECT_LABELS[k]}
            inputMode="decimal"
            value={fields[k]}
            onChange={(e) => setFields({ ...fields, [k]: e.target.value })}
          />
        ))}
      </fieldset>
      {error ? (
        <Alert tone="danger" title="Zone non mesurée">
          {error}
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={busy} icon={<Crop aria-hidden className="size-5" />} onClick={() => void measure()}>
          Mesurer la zone
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </div>
  );
}
