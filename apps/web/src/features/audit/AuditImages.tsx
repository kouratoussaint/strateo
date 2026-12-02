import { Crop, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useServices } from '../../app/services';
import { analyzeAuditImage, MAX_AUDIT_IMAGES } from '../../audit/images';
import type { ImageDraft } from '../../audit/draft';
import { MAX_TEXT_REGIONS, regionVerdict, WCAG_TEXT_CONTRAST } from '../../audit/text-regions';
import { Alert, Badge, Button } from '../../components/ui';
import { ImageDecodeError } from '../../lab/decode-image';
import { formatWithUnit } from '../../lab/format';
import { TextRegionEditor } from './TextRegionEditor';

let imageSeq = 0;

/**
 * Fichiers des visuels gardés en mémoire le temps de la saisie, pour mesurer les zones de texte (ADR-0043) ; jamais
 * envoyés ni enregistrés. Après un rechargement de la page, ils ne sont plus disponibles.
 */
const auditImageFiles = new Map<string, File>();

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
  const [editing, setEditing] = useState<string | null>(null);
  const replace = (key: string, patch: Partial<ImageDraft>) => onChange(items.map((x) => (x.key === key ? { ...x, ...patch } : x)));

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
        auditImageFiles.set(image.key, file);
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
          De préférence les fichiers d’origine : les formats et tailles mesurés sur une capture d’écran ne sont pas fiables. Les images sont analysées
          sur cet appareil ; seuls leur nom, leur empreinte et les mesures sont enregistrés.
          {brandColors.length > 0
            ? ' Comparaison aux couleurs du kit de marque de l’espace.'
            : ' Sans couleurs dans le kit de marque, la cohérence avec la marque reste N/D.'}
        </p>
      </div>
      {busy ? (
        <p className="text-fg-muted" role="status">
          Analyse des visuels…
        </p>
      ) : null}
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
            const regions = i.textRegions ?? [];
            const file = auditImageFiles.get(i.key);
            return (
              <li key={i.key} className="flex flex-col gap-3 rounded-button border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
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
                    onClick={() => {
                      auditImageFiles.delete(i.key);
                      if (editing === i.key) setEditing(null);
                      onChange(items.filter((x) => x.key !== i.key));
                    }}
                  >
                    Retirer
                  </Button>
                </div>
                <div className="flex flex-col gap-2">
                  <span className="text-secondary font-medium text-fg">
                    Zones de texte ({regions.length} sur {MAX_TEXT_REGIONS} au plus)
                  </span>
                  {regions.length > 0 ? (
                    <ul className="flex flex-col gap-1">
                      {regions.map((r, n) => (
                        <li key={r.key} className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex flex-wrap items-center gap-2 text-secondary text-fg">
                            Zone {n + 1} :
                            <Badge tone={!r.separable ? 'neutral' : r.ratio >= WCAG_TEXT_CONTRAST ? 'success' : 'warning'}>{regionVerdict(r)}</Badge>
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Retirer la zone ${n + 1} de ${i.name}`}
                            icon={<Trash2 aria-hidden className="size-5" />}
                            onClick={() => replace(i.key, { textRegions: regions.filter((x) => x.key !== r.key) })}
                          >
                            Retirer
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-secondary text-fg-muted">Sans zone indiquée, le contraste du texte (VISUAL_007) reste N/D.</p>
                  )}
                  {editing === i.key && file ? (
                    <TextRegionEditor
                      file={file}
                      name={i.name}
                      decode={imageDecoder}
                      onCancel={() => setEditing(null)}
                      onMeasured={(r) => {
                        replace(i.key, { textRegions: [...regions, r] });
                        setEditing(null);
                      }}
                    />
                  ) : null}
                  {editing !== i.key && regions.length < MAX_TEXT_REGIONS ? (
                    file ? (
                      <div>
                        <Button variant="secondary" size="sm" icon={<Crop aria-hidden className="size-5" />} onClick={() => setEditing(i.key)}>
                          Indiquer une zone de texte
                        </Button>
                      </div>
                    ) : (
                      <p className="text-secondary text-fg-muted">
                        Pour indiquer une zone de texte, ajoutez de nouveau ce visuel (fichier plus disponible).
                      </p>
                    )
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
