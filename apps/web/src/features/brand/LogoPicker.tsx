import { Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useServices } from '../../app/services';
import { LOGO_ERROR_MESSAGES, LogoError, logoDataUrl, prepareLogo, type Logo } from '../../brand/logo';
import { Alert, Button } from '../../components/ui';
import { dataErrorMessage } from '../../data/messages';

/**
 * Choix d'un logo : l'image est réduite et nettoyée sur l'appareil avant tout envoi (ADR-0033). Aperçu, remplacement
 * et retrait ; en lecture seule, simple aperçu.
 */
export function LogoPicker({
  label,
  alt,
  logo,
  editable,
  busy,
  error,
  onChange,
}: {
  label: string;
  /** Texte alternatif de l'aperçu (« Logo de Maison Lysa »). */
  alt: string;
  logo: Logo | null;
  editable: boolean;
  busy: boolean;
  /** Erreur d'enregistrement (serveur ou réseau). */
  error: unknown;
  onChange: (logo: Logo | null) => void;
}) {
  const { logoCodec } = useServices();
  const inputId = useId();
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    setPreparing(true);
    try {
      onChange(await prepareLogo(new Uint8Array(await file.arrayBuffer()), logoCodec));
    } catch (e) {
      setProblem(e instanceof LogoError ? LOGO_ERROR_MESSAGES[e.kind] : LOGO_ERROR_MESSAGES.unreadable);
    } finally {
      setPreparing(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {logo ? (
        <div className="flex h-28 w-fit items-center rounded-button border border-border bg-surface p-3">
          <img src={logoDataUrl(logo)} alt={alt} className="max-h-24 max-w-60 object-contain" />
        </div>
      ) : (
        <p className="text-fg-muted">Aucun logo.</p>
      )}
      {editable ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={inputId} className="font-medium text-fg">
            {label}
          </label>
          <input
            id={inputId}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy || preparing}
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = '';
            }}
            className="text-fg file:mr-3 file:rounded-button file:border file:border-input file:bg-surface file:px-4 file:py-2 file:text-primary-fg"
          />
          <p className="text-secondary text-fg-muted">
            PNG, JPEG ou WebP. L’image est réduite à 400 pixels et nettoyée (métadonnées supprimées) sur cet appareil avant
            l’envoi.
          </p>
          {logo ? (
            <div>
              <Button variant="ghost" size="sm" icon={<Trash2 aria-hidden className="size-5" />} disabled={busy || preparing} onClick={() => onChange(null)}>
                Retirer le logo
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {problem ? (
        <Alert tone="danger" title="Logo refusé">
          {problem}
        </Alert>
      ) : null}
      {error ? (
        <Alert tone="danger" title="Enregistrement impossible">
          {dataErrorMessage(error)}
        </Alert>
      ) : null}
    </div>
  );
}
