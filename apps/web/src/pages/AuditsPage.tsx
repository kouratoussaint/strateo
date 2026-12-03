import { IconTile } from '../components/visual';
import { IllustrationEmptyFolder } from '../components/visual/illustrations';
import { ClipboardList, FilePlus2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { managesClients } from '../app/navigation';
import { AUDIT_TYPE_LABELS } from '../audit/draft';
import { Button, Card, EmptyState, ErrorState, LoadingState, SelectField } from '../components/ui';
import { filterAudits, hasFilters, NO_AUDIT_FILTERS, workspaceFilterOptions, type AuditFilters } from '../data/audit-lists';
import { AUDITS_LIST_MAX } from '../data/audits';
import { dataErrorMessage } from '../data/messages';
import { useAllAudits } from '../data/useAudits';
import { useProfile } from '../data/useProfile';
import { useWorkspaces } from '../data/useWorkspaces';
import type { WorkspaceSummary } from '../data/workspaces';
import { AuditLink } from '../features/audits/AuditLink';
import { usePageTitle } from '../hooks/usePageTitle';
import { PendingAudits } from '../offline/PendingAudits';

const TYPE_OPTIONS = [{ value: '', label: 'Tous les types' }, ...Object.entries(AUDIT_TYPE_LABELS).map(([value, label]) => ({ value, label }))];

const newAuditPath = (workspaceId: string) => `/espaces/${workspaceId}/audits/nouveau`;

/** Lancement d'un audit : directement s'il n'y a qu'un espace actif, après le choix de l'espace sinon. */
function NewAudit({ active, clients }: { active: readonly WorkspaceSummary[]; clients: boolean }) {
  const navigate = useNavigate();
  const [choice, setChoice] = useState(active[0]?.id ?? '');
  if (active.length === 0) {
    return (
      <p className="text-fg-muted">
        Aucun espace actif à auditer.{' '}
        {clients ? (
          <Link to="/clients" className="font-medium text-primary-fg underline underline-offset-4">
            Ajouter un client
          </Link>
        ) : (
          'Réactivez votre espace depuis sa fiche pour lancer un audit.'
        )}
      </p>
    );
  }
  const only = active.length === 1 ? active[0] : null;
  if (only) {
    return (
      <div className="flex flex-col gap-2">
        <div>
          <Button asChild icon={<FilePlus2 aria-hidden className="size-5" />}>
            <Link to={newAuditPath(only.id)}>Nouvel audit</Link>
          </Button>
        </div>
        <p className="text-secondary text-fg-muted">Pour l’espace {only.name}.</p>
      </div>
    );
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const selected = active.find((w) => w.id === choice) ?? active[0];
    if (selected) void navigate(newAuditPath(selected.id));
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="sm:min-w-72">
        <SelectField
          label="Espace à auditer"
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
          options={active.map((w) => ({ value: w.id, label: w.name }))}
        />
      </div>
      <Button type="submit" icon={<FilePlus2 aria-hidden className="size-5" />}>
        Nouvel audit
      </Button>
    </form>
  );
}

/** Tous les audits des espaces de l'utilisateur, filtrables par espace et par type ; aucun chiffre inventé. */
export function AuditsPage() {
  usePageTitle('Audits');
  const audits = useAllAudits();
  const workspaces = useWorkspaces();
  const profile = useProfile();
  const [filters, setFilters] = useState<AuditFilters>(NO_AUDIT_FILTERS);
  const shown = useMemo(() => (audits.data ? filterAudits(audits.data, filters) : []), [audits.data, filters]);
  const workspaceOptions = useMemo(() => workspaceFilterOptions(audits.data ?? []), [audits.data]);
  const active = (workspaces.data ?? []).filter((w) => !w.archived);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-3 text-h1 font-bold text-fg">
          <IconTile icon={ClipboardList} tone="blue" size="lg" />
          Audits
        </h1>
        <p className="text-fg-muted">Les audits de vos espaces, du plus récent au plus ancien. Chacun reste consultable et comparable.</p>
      </div>

      <Card className="flex flex-col gap-3 p-6">
        <h2 className="text-h3 font-semibold text-fg">Lancer un audit</h2>
        {workspaces.isPending ? <LoadingState label="Chargement des espaces…" /> : null}
        {workspaces.isLoadingError ? (
          <ErrorState
            titleAs="h3"
            title="Espaces indisponibles"
            description={dataErrorMessage(workspaces.error)}
            onRetry={() => void workspaces.refetch()}
          />
        ) : null}
        {workspaces.data ? <NewAudit active={active} clients={managesClients(profile.data?.accountMode)} /> : null}
      </Card>

      <section aria-labelledby="titre-audits" className="flex flex-col gap-4">
        <h2 id="titre-audits" className="text-h2 font-semibold text-fg">
          Audits réalisés
        </h2>
        <PendingAudits />
        {audits.isPending ? <LoadingState label="Chargement des audits…" /> : null}
        {audits.isLoadingError ? (
          <ErrorState titleAs="h3" title="Audits indisponibles" description={dataErrorMessage(audits.error)} onRetry={() => void audits.refetch()} />
        ) : null}
        {audits.data && audits.data.length === 0 ? (
          <EmptyState
            illustration={<IllustrationEmptyFolder className="max-w-[220px]" />}
            title="Aucun audit pour l’instant"
            description="Un audit analyse les données que vous fournissez (profil, publications, statistiques) et en tire un score et des conseils justifiés."
          />
        ) : null}
        {audits.data && audits.data.length > 0 ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {workspaceOptions.length > 2 ? (
                <SelectField
                  label="Espace"
                  value={filters.workspaceId}
                  onChange={(e) => setFilters({ ...filters, workspaceId: e.target.value })}
                  options={workspaceOptions}
                />
              ) : null}
              <SelectField
                label="Type d’audit"
                value={filters.type}
                onChange={(e) => setFilters({ ...filters, type: e.target.value })}
                options={TYPE_OPTIONS}
              />
            </div>
            <p aria-live="polite" className="text-secondary text-fg-muted">
              {shown.length === 0
                ? 'Aucun audit ne correspond à ces filtres.'
                : `${shown.length} audit${shown.length > 1 ? 's' : ''}${hasFilters(filters) ? ' correspondant aux filtres' : ''}`}
            </p>
            {shown.length === 0 && hasFilters(filters) ? (
              <div>
                <Button variant="secondary" onClick={() => setFilters(NO_AUDIT_FILTERS)}>
                  Effacer les filtres
                </Button>
              </div>
            ) : null}
            <ul className="flex flex-col gap-2">
              {shown.map((a) => (
                <li key={a.id}>
                  <AuditLink audit={a} workspace={{ name: a.workspaceName, archived: a.workspaceArchived }} />
                </li>
              ))}
            </ul>
            {audits.data.length >= AUDITS_LIST_MAX ? (
              <p className="text-secondary text-fg-muted">
                Seuls les {AUDITS_LIST_MAX} audits les plus récents sont listés ici ; l’historique de chaque espace reste sur sa fiche.
              </p>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
