import { Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useServices } from '../../app/services';
import { analyzeAuditImage, MAX_AUDIT_IMAGES } from '../../audit/images';
import type { ImageDraft } from '../../audit/draft';
import { Alert, Badge, Button } from '../../components/ui';
import { ImageDecodeError } from '../../lab/decode-image';
import { formatWithUnit } from '../../lab/format';

let imageSeq = 0;

/** Visuels publiés analysés sur l'appareil pour l'audit (ADR-0035) ; fichiers jamais envoyés ni conservés. */
export function AuditImages({
  items,
  brandColors,
  platform,
  onChange,
}: {
  items: readonly ImageDraft[];
  brandColors: readonly string[];
  platform: string;
  onChange: (items: ImageDraft[]) => void;
}) {
  const { imageDecoder } = useServices();
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const add = async (files: File[]) => {
    setBusy(true);
    const errors: string[] = [];
    const next = [...items];
    for (const file of files) {
      if (next.length >= MAX_AUDIT_IMAGES) {
        errors.push(`${MAX_AUDIT_IMAGES} visuels au plus : « ${file.name} » n’a pas été ajouté.`);
        continue;
      }
      try {
        const image = await analyzeAuditImage(file, imageDecoder, brandColors, `visuel-${++imageSeq}`);
        if (next.some((i) => i.sha256 === image.sha256)) {
          errors.push(`« ${file.name} » est déjà dans la liste.`);
          continue;
        }
        next.push(image);
      } catch (e) {
        errors.push(`« ${file.name} » : ${e instanceof ImageDecodeError ? e.message : 'image non analysée.'}`);
      }
      // Rend la main au navigateur entre deux images (analyse synchrone).
      await new Promise((r) => setTimeout(r, 0));
    }
    setProblems(errors);
    setBusy(false);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="font-medium text-fg">
          Visuels publiés ({items.length} sur {MAX_AUDIT_IMAGES} au plus)
        </label>
        <input
          id={inputId}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          disabled={busy || items.length >= MAX_AUDIT_IMAGES}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length > 0) void add(files);
          }}
          className="text-fg file:mr-3 file:rounded-button file:border file:border-input file:bg-surface file:px-4 file:py-2 file:text-primary-fg"
        />
        <p className="text-secondary text-fg-muted">
          De préférence les fichiers d’origine : les formats et tailles mesurés sur une capture d’écran ne sont pas
          fiables. Les images sont analysées sur cet appareil ; seuls leur nom, leur empreinte et les mesures sont
          enregistrés.
          {brandColors.length > 0 ? ' Comparaison aux couleurs du kit de marque de l’espace.' : ' Sans couleurs dans le kit de marque, la cohérence avec la marque reste N/D.'}
        </p>
      </div>
      {busy ? <p className="text-fg-muted" role="status">Analyse des visuels…</p> : null}
      {problems.length > 0 ? (
        <Alert tone="warning" title="Certains visuels n’ont pas été ajoutés">
          <ul className="list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {items.map((i) => {
            const formats = i.formats.filter((f) => platform === '' || f.platform === platform);
            return (
              <li key={i.key} className="flex flex-wrap items-center justify-between gap-2 rounded-button border border-border p-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-medium break-all text-fg">{i.name}</span>
                  <span className="text-secondary text-fg-muted">
                    {i.width} × {i.height} px · couleurs de marque : {formatWithUnit(i.brandCoverage, 'percent')}
                  </span>
                  <span>
                    {formats.length === 0 ? (
                      <Badge tone="warning">Format non recommandé{platform ? ` sur ${platform}` : ''}</Badge>
                    ) : formats.some((f) => f.meetsRecommendedSize) ? (
                      <Badge tone="success">Format et taille recommandés</Badge>
                    ) : (
                      <Badge tone="warning">Format recommandé, taille insuffisante</Badge>
                    )}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Retirer ${i.name}`}
                  icon={<Trash2 aria-hidden className="size-5" />}
                  onClick={() => onChange(items.filter((x) => x.key !== i.key))}
                >
                  Retirer
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
