import { Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Alert, Button } from '../../components/ui';
import { dataErrorMessage } from '../../data/messages';
import { useDeleteAudit } from '../../data/useAudits';

/** Suppression d'un audit de l'historique, après confirmation explicite (irréversible). */
export function DeleteAudit({ auditId, workspaceId }: { auditId: string; workspaceId: string }) {
  const [confirming, setConfirming] = useState(false);
  const remove = useDeleteAudit(workspaceId);
  const navigate = useNavigate();
  const confirmRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  if (!confirming) {
    return (
      <div>
        <Button variant="ghost" icon={<Trash2 aria-hidden className="size-5" />} onClick={() => setConfirming(true)}>
          Supprimer l’audit
        </Button>
      </div>
    );
  }
  return (
    <div ref={confirmRef} tabIndex={-1} role="group" aria-label="Confirmer la suppression de l’audit" className="flex flex-col gap-3 rounded-button outline-none">
      <Alert tone="warning" title="Supprimer définitivement cet audit ?">
        Ses résultats, ses recommandations et le plan d’action créé à partir de lui seront supprimés. Cette action est irréversible.
      </Alert>
      {remove.isError ? (
        <Alert tone="danger" title="Suppression impossible">
          {dataErrorMessage(remove.error)}
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="danger"
          icon={<Trash2 aria-hidden className="size-5" />}
          loading={remove.isPending}
          onClick={() =>
            remove.mutate(auditId, { onSuccess: () => void navigate(`/espaces/${workspaceId}`, { replace: true }) })
          }
        >
          Supprimer définitivement
        </Button>
        <Button variant="secondary" disabled={remove.isPending} onClick={() => setConfirming(false)}>
          Annuler
        </Button>
      </div>
    </div>
  );
}
