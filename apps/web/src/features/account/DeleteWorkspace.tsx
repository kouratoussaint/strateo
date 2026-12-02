import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useServices } from '../../app/services';
import { useCurrentUser } from '../../auth/AuthProvider';
import { Alert, Button, Card, TextField } from '../../components/ui';
import { dataErrorMessage } from '../../data/messages';
import { workspacesKey } from '../../data/useWorkspaces';
import type { WorkspaceDetail } from '../../data/workspace-detail';

/** Suppression d'un espace par son propriétaire, confirmée par la saisie du nom exact (delete_workspace). */
export function DeleteWorkspace({ w }: { w: WorkspaceDetail }) {
  const { account } = useServices();
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (w.role !== 'owner') return null;

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await account.deleteWorkspace(w.id, name);
      queryClient.removeQueries({ queryKey: ['workspace', user.id, w.id] });
      await queryClient.invalidateQueries({ queryKey: workspacesKey(user.id) });
      void navigate('/', { replace: true });
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-h3 font-semibold text-fg">Supprimer l’espace</h2>
      <p className="text-fg-muted">
        Supprime définitivement l’espace, ses audits, plans d’action, fichiers et accès. Archivez-le plutôt si vous souhaitez le garder en
        lecture seule.
      </p>
      <div className="max-w-sm">
        <TextField label="Saisissez le nom exact de l’espace" value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </div>
      {error ? (
        <Alert tone="danger" title="Suppression impossible">
          {dataErrorMessage(error)}
        </Alert>
      ) : null}
      <div>
        <Button variant="danger" icon={<Trash2 aria-hidden className="size-5" />} loading={busy} disabled={name !== w.name} onClick={() => void remove()}>
          Supprimer définitivement l’espace
        </Button>
      </div>
    </Card>
  );
}
