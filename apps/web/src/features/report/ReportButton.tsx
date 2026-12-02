import { FileDown } from 'lucide-react';
import { useState } from 'react';
import { Alert, Button } from '../../components/ui';
import { fromBase64 } from '../../brand/logo';
import type { AuditDetail } from '../../data/audits';
import { useBrandKit, useMyLogo } from '../../data/useBrand';
import type { ActionPlan } from '../../data/plans';
import type { WorkspaceDetail } from '../../data/workspace-detail';
import { useSound } from '../../settings/PreferencesContext';

type State = { kind: 'idle' } | { kind: 'busy' } | { kind: 'done'; fileName: string } | { kind: 'error' };

/** Rapport PDF généré sur l'appareil, à la demande (chargé seulement au clic). */
export function ReportButton({
  audit,
  plan,
  workspace,
  preparedBy,
}: {
  audit: AuditDetail;
  plan: ActionPlan | null | undefined;
  workspace: WorkspaceDetail | undefined;
  preparedBy: string | null;
}) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const sound = useSound();
  // Logos du kit de marque et du préparateur (ADR-0033) ; indisponibles : rapport sans logo.
  const kit = useBrandKit(audit.workspaceId);
  const mine = useMyLogo();
  const ready = workspace !== undefined && plan !== undefined && !kit.isPending && !mine.isPending;
  const generate = async () => {
    if (!workspace || plan === undefined) return;
    setState({ kind: 'busy' });
    try {
      const { downloadReport } = await import('../../report/download');
      const clientLogo = kit.data?.logo;
      const preparerLogo = mine.data;
      const { fileName } = await downloadReport(
        {
          audit,
          plan,
          workspaceName: workspace.name,
          preparedBy,
          generatedAt: new Date(),
          timezone: workspace.profile?.timezone ?? 'Africa/Ouagadougou',
        },
        { client: clientLogo ? fromBase64(clientLogo.png) : null, preparer: preparerLogo ? fromBase64(preparerLogo.png) : null },
      );
      setState({ kind: 'done', fileName });
      sound('report_ready');
    } catch {
      setState({ kind: 'error' });
      sound('warning');
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button variant="secondary" icon={<FileDown aria-hidden className="size-5" />} loading={state.kind === 'busy'} disabled={!ready} onClick={() => void generate()}>
          Télécharger le rapport PDF
        </Button>
      </div>
      <div aria-live="polite">
        {state.kind === 'done' ? <p className="text-secondary text-fg-muted">Rapport enregistré : {state.fileName}</p> : null}
      </div>
      {state.kind === 'error' ? (
        <Alert tone="danger" title="Rapport non généré">
          Les ressources du rapport n’ont pas pu être chargées. Vérifiez votre connexion puis réessayez.
        </Alert>
      ) : null}
    </div>
  );
}
