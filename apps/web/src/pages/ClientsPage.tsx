import { canonicalPlatform, IconTile, ScoreRing, SocialIcon, WorkspaceAvatar } from '../components/visual';
import { latestAuditPerWorkspace } from '../data/audit-lists';
import { useAllAudits } from '../data/useAudits';
import { latestAuditLine } from './HomePage';
import { Plus, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from '../components/ui';
import { countryByCode } from '../data/geo';
import { dataErrorMessage } from '../data/messages';
import { useAddWorkspace } from '../data/useWorkspaceDetail';
import { useSectors, useWorkspaces } from '../data/useWorkspaces';
import { WORKSPACE_TYPE_LABELS } from '../data/workspaces';
import { SpaceForm } from '../features/workspaces/SpaceForm';
import { usePageTitle } from '../hooks/usePageTitle';
import { cn } from '../lib/cn';

/** Portefeuille du Social Media Manager : un espace isolé par client ou prospect. */
export function ClientsPage() {
  usePageTitle('Clients');
  const workspaces = useWorkspaces();
  const sectors = useSectors();
  const audits = useAllAudits();
  const latestByWorkspace = useMemo(() => new Map(latestAuditPerWorkspace(audits.data ?? []).map((a) => [a.workspaceId, a])), [audits.data]);
  const add = useAddWorkspace();
  const [adding, setAdding] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [archivedView, setArchivedView] = useState(false);

  const clients = (workspaces.data ?? []).filter((w) => w.type === 'client' || w.type === 'prospect');
  const shown = clients.filter((w) => w.archived === archivedView);
  const sectorLabel = (id: string | null) => sectors.data?.find((s) => s.id === id)?.label ?? 'Secteur non renseigné';

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-3 text-h1 font-bold text-fg">
          <IconTile icon={Users} tone="pink" size="lg" />
          Clients
        </h1>
        {!adding ? (
          <Button icon={<Plus aria-hidden className="size-5" />} onClick={() => setAdding(true)}>
            Ajouter un client
          </Button>
        ) : null}
      </div>

      {adding ? (
        <Card className="flex flex-col gap-4 p-6">
          <h2 className="text-h3 font-semibold text-fg">Nouveau client</h2>
          <SpaceForm
            key={formKey}
            clients
            nameLabel="Nom du client"
            submitLabel="Ajouter le client"
            pending={add.isPending}
            error={add.isError ? add.error : null}
            onSubmit={(input) =>
              add.mutate(input, {
                onSuccess: () => {
                  setAdding(false);
                  setFormKey((k) => k + 1);
                  add.reset();
                },
              })
            }
            secondaryAction={
              <Button variant="ghost" onClick={() => setAdding(false)} disabled={add.isPending}>
                Annuler
              </Button>
            }
          />
        </Card>
      ) : null}

      <div role="group" aria-label="Filtrer les clients" className="flex gap-2">
        {[
          { value: false, label: 'Actifs' },
          { value: true, label: 'Archivés' },
        ].map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={archivedView === o.value}
            onClick={() => setArchivedView(o.value)}
            className={cn(
              'h-(--st-size-touch-min) rounded-button border px-4 font-medium',
              archivedView === o.value ? 'border-primary bg-primary text-on-primary' : 'border-input bg-surface text-fg',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>

      {workspaces.isPending ? <Skeleton className="h-28 w-full" /> : null}
      {workspaces.isLoadingError ? (
        <ErrorState
          titleAs="h2"
          title="Clients indisponibles"
          description={dataErrorMessage(workspaces.error)}
          onRetry={() => void workspaces.refetch()}
        />
      ) : null}
      {workspaces.data && shown.length === 0 ? (
        <Card className="p-2">
          <EmptyState
            titleAs="h2"
            title={archivedView ? 'Aucun client archivé' : 'Aucun client actif'}
            description={archivedView ? 'Les clients archivés apparaîtront ici.' : 'Ajoutez un client ou un prospect pour commencer.'}
          />
        </Card>
      ) : null}
      {shown.length > 0 ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {shown.map((w) => {
            const place = [w.city, countryByCode(w.country)?.label ?? w.country].filter(Boolean).join(', ');
            const latest = latestByWorkspace.get(w.id);
            const platforms = [...new Set((audits.data ?? []).filter((a) => a.workspaceId === w.id && a.platform).map((a) => canonicalPlatform(a.platform as string)))];
            return (
              <li key={w.id}>
                <Link to={`/espaces/${w.id}`} className="block h-full rounded-card focus-visible:outline-2">
                  <Card className="st-link-card flex h-full items-center gap-4 p-5">
                    <WorkspaceAvatar name={w.name} size={52} />
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-h3 font-semibold text-fg">{w.name}</h2>
                        <Badge tone={w.type === 'prospect' ? 'warning' : 'primary'}>{WORKSPACE_TYPE_LABELS[w.type]}</Badge>
                      </div>
                      <p className="text-secondary text-fg-muted">{sectorLabel(w.sectorId)}</p>
                      {place ? <p className="text-secondary text-fg-muted">{place}</p> : null}
                      {platforms.length > 0 ? (
                        <p className="flex items-center gap-1">
                          <span className="sr-only">Réseaux audités : {platforms.join(', ')}</span>
                          {platforms.map((p) => (
                            <SocialIcon key={p} platform={p} size={24} />
                          ))}
                        </p>
                      ) : null}
                    </div>
                    {latest ? (
                      <span className="flex flex-col items-center gap-1">
                        <ScoreRing score={latest.globalScore} size={56} decorative />
                        <span className="sr-only">{latestAuditLine(latest)}</span>
                      </span>
                    ) : null}
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
