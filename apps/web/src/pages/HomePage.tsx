import { Archive, MapPin } from 'lucide-react';
import { Link } from 'react-router';
import { Badge, Card, ErrorState, Skeleton } from '../components/ui';
import { countryByCode } from '../data/geo';
import { dataErrorMessage } from '../data/messages';
import { useProfile } from '../data/useProfile';
import { useSectors, useWorkspaces } from '../data/useWorkspaces';
import { WORKSPACE_TYPE_LABELS, type WorkspaceSummary } from '../data/workspaces';
import { usePageTitle } from '../hooks/usePageTitle';

function WorkspaceCard({ workspace, sectorLabel }: { workspace: WorkspaceSummary; sectorLabel: string | null }) {
  const place = [workspace.city, countryByCode(workspace.country)?.label ?? workspace.country].filter(Boolean).join(', ');
  return (
    <Link to={`/espaces/${workspace.id}`} className="block rounded-card focus-visible:outline-2">
      <Card className="flex flex-col gap-3 p-5 transition-colors hover:bg-background">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-h3 font-semibold text-fg">{workspace.name}</h3>
          <Badge tone={workspace.type === 'prospect' ? 'warning' : 'primary'}>{WORKSPACE_TYPE_LABELS[workspace.type]}</Badge>
          {workspace.archived ? (
            <Badge tone="neutral">
              <Archive aria-hidden className="size-4" /> Archivé
            </Badge>
          ) : null}
        </div>
        <dl className="flex flex-col gap-1 text-secondary text-fg-muted">
          <div>
            <dt className="sr-only">Secteur</dt>
            <dd>{sectorLabel ?? 'Secteur non renseigné'}</dd>
          </div>
          {place ? (
            <div className="flex items-center gap-1">
              <dt className="sr-only">Localisation</dt>
              <MapPin aria-hidden className="size-4" />
              <dd>{place}</dd>
            </div>
          ) : null}
        </dl>
      </Card>
    </Link>
  );
}

/** Accueil connecté : espaces de l'utilisateur. N'annonce que ce qui est disponible ; aucune donnée fictive. */
export function HomePage() {
  usePageTitle('Accueil');
  const profile = useProfile();
  const workspaces = useWorkspaces();
  const sectors = useSectors();
  const clients = profile.data?.accountMode === 'smm' || profile.data?.accountMode === 'agency';
  const sectorLabel = (id: string | null) => sectors.data?.find((s) => s.id === id)?.label ?? null;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1 font-bold text-fg">{profile.data?.displayName ? `Bonjour ${profile.data.displayName}` : 'Bonjour'}</h1>
        <p className="text-fg-muted">Votre stratégie digitale, intelligemment.</p>
      </div>
      <section aria-labelledby="titre-espaces" className="flex flex-col gap-3">
        <h2 id="titre-espaces" className="text-h2 font-semibold text-fg">
          {clients ? 'Mes clients' : 'Mon espace'}
        </h2>
        {workspaces.isPending ? <Skeleton className="h-28 w-full" /> : null}
        {workspaces.isLoadingError ? (
          <ErrorState
            titleAs="h3"
            title="Espaces indisponibles"
            description={dataErrorMessage(workspaces.error)}
            onRetry={() => void workspaces.refetch()}
          />
        ) : null}
        {workspaces.data ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {workspaces.data.map((w) => (
              <li key={w.id}>
                <WorkspaceCard workspace={w} sectorLabel={sectorLabel(w.sectorId)} />
              </li>
            ))}
          </ul>
        ) : null}
        {clients ? (
          <Link to="/clients" className="text-secondary font-medium text-primary-fg underline underline-offset-4">
            Gérer mes clients
          </Link>
        ) : null}
      </section>
      {clients ? (
        <section aria-labelledby="titre-outils" className="flex flex-col gap-2">
          <h2 id="titre-outils" className="text-h2 font-semibold text-fg">
            Outils
          </h2>
          <p className="text-fg-muted">Analyser un texte, une image ou des couleurs, calculer un taux d’engagement.</p>
          <Link to="/outils" className="text-secondary font-medium text-primary-fg underline underline-offset-4">
            Ouvrir les outils
          </Link>
        </section>
      ) : null}
    </div>
  );
}
