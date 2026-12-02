import { Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useServices } from '../../app/services';
import { useAuth, useCurrentUser } from '../../auth/AuthProvider';
import { Alert, Button, Card, TextField } from '../../components/ui';
import { DELETE_ACCOUNT_CONFIRMATION } from '../../data/account';
import { collectExport, downloadJson, exportFileName } from '../../data/export';
import { dataErrorMessage } from '../../data/messages';
import { useSound } from '../../settings/PreferencesContext';

/** Portabilité et suppression : export de toutes les données du compte, suppression définitive du compte. */
export function DataSection() {
  const services = useServices();
  const user = useCurrentUser();
  const { gateway } = useAuth();
  const sound = useSound();
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<string | null>(null);
  const [exportError, setExportError] = useState<unknown>(null);
  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  const doExport = async () => {
    setExporting(true);
    setExportError(null);
    setExported(null);
    try {
      const now = new Date();
      const data = await collectExport(services, user, now);
      const name = exportFileName(now);
      downloadJson(data, name);
      setExported(name);
      sound('success');
    } catch (e) {
      setExportError(e);
    } finally {
      setExporting(false);
    }
  };

  const doDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await services.account.deleteAccount(confirmation.trim());
      // Le compte n'existe plus : fermeture de la session sur cet appareil (cache vidé par la déconnexion).
      await gateway.signOut();
    } catch (e) {
      setDeleteError(e);
      setDeleting(false);
    }
  };

  return (
    <>
      <Card className="flex flex-col gap-4 p-6">
        <h2 className="text-h3 font-medium text-fg">Vos données</h2>
        <p className="text-fg-muted">
          Téléchargez toutes les données de votre compte (espaces, fiches, audits, preuves, plans d’action) dans un fichier JSON lisible
          par d’autres outils.
        </p>
        <div>
          <Button variant="secondary" icon={<Download aria-hidden className="size-5" />} loading={exporting} onClick={() => void doExport()}>
            Exporter mes données
          </Button>
        </div>
        <div aria-live="polite">{exported ? <p className="text-secondary text-fg-muted">Fichier enregistré : {exported}</p> : null}</div>
        {exportError ? (
          <Alert tone="danger" title="Export impossible">
            {dataErrorMessage(exportError)}
          </Alert>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-4 p-6">
        <h2 className="text-h3 font-medium text-fg">Supprimer mon compte</h2>
        <Alert tone="warning" title="Action définitive">
          Vos espaces (et ceux de vos clients que vous gérez), leurs audits, plans et fichiers, ainsi que votre profil seront supprimés. Vos
          accès aux espaces d’autres personnes seront retirés. Exportez vos données avant si vous souhaitez les garder.
        </Alert>
        <div className="max-w-sm">
          <TextField
            label={`Saisissez ${DELETE_ACCOUNT_CONFIRMATION} pour confirmer`}
            value={confirmation}
            autoComplete="off"
            onChange={(e) => setConfirmation(e.target.value)}
          />
        </div>
        {deleteError ? (
          <Alert tone="danger" title="Suppression impossible">
            {dataErrorMessage(deleteError)}
          </Alert>
        ) : null}
        <div>
          <Button
            variant="danger"
            icon={<Trash2 aria-hidden className="size-5" />}
            loading={deleting}
            disabled={confirmation.trim() !== DELETE_ACCOUNT_CONFIRMATION}
            onClick={() => void doDelete()}
          >
            Supprimer définitivement mon compte
          </Button>
        </div>
      </Card>
    </>
  );
}
