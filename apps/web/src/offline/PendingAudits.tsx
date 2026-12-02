import { CloudUpload, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useServices } from '../app/services';
import { useCurrentUser } from '../auth/AuthProvider';
import { Alert, Badge, Button } from '../components/ui';
import { dataErrorMessage } from '../data/messages';
import { DataError } from '../data/profiles';
import { flushOutbox } from './sync';
import { useOutbox } from './useOutbox';

/** Audits enregistrés sur l'appareil en attente d'envoi (ou refusés par le serveur) pour un espace, ou pour tous. */
export function PendingAudits({ workspaceId }: { workspaceId?: string }) {
  const services = useServices();
  const user = useCurrentUser();
  const outbox = useOutbox();
  const [busy, setBusy] = useState<string | null>(null);
  const entries = (outbox.data ?? []).filter((e) => (workspaceId === undefined || e.workspaceId === workspaceId) && e.kind === 'audit.save');
  if (entries.length === 0) return null;

  const retry = async (id: string) => {
    const entry = entries.find((e) => e.id === id);
    if (!entry) return;
    setBusy(id);
    try {
      await services.outbox.put({ ...entry, status: 'pending', error: null });
      await flushOutbox(services, user.id);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold text-fg">Sur cet appareil</h3>
      <ul className="flex flex-col gap-2">
        {entries.map((e) => (
          <li key={e.id} className="flex flex-col gap-2 rounded-button border border-dashed border-border px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-fg">{e.label}</span>
              {e.status === 'pending' ? (
                <Badge tone="info">
                  <CloudUpload aria-hidden className="size-4" /> En attente d’envoi
                </Badge>
              ) : (
                <Badge tone="danger">Envoi refusé</Badge>
              )}
            </div>
            {e.status === 'failed' ? (
              <>
                <Alert tone="danger" title="Le serveur a refusé cet audit">
                  {dataErrorMessage(new DataError((e.error ?? 'unknown') as DataError['kind']))}
                </Alert>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" loading={busy === e.id} icon={<RefreshCw aria-hidden className="size-5" />} onClick={() => void retry(e.id)}>
                    Réessayer
                  </Button>
                  <Button variant="ghost" size="sm" icon={<Trash2 aria-hidden className="size-5" />} onClick={() => void services.outbox.remove(e.id)}>
                    Abandonner cet audit
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-secondary text-fg-muted">Il sera envoyé automatiquement dès que la connexion le permettra.</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
