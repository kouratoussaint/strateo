import type { AuditType } from '@strateo/audit-engine';
import { Archive, MapPin, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { AUDIT_TYPE_LABELS } from '../audit/draft';
import { PRIORITY_LABELS, PRIORITY_TONES } from '../audit/labels';
import { Alert, Badge, Button, Card, ErrorState, Skeleton } from '../components/ui';
import { latestAuditPerWorkspace } from '../data/audit-lists';
import type { AdviceItem, AuditListItem } from '../data/audits';
import { countryByCode } from '../data/geo';
import { dataErrorMessage } from '../data/messages';
import { dueLabel, type OpenTask } from '../data/plans';
import { useAdvice, useAllAudits } from '../data/useAudits';
import { useOpenTasks } from '../data/usePlans';
import { useProfile } from '../data/useProfile';
import { useSectors, useWorkspaces } from '../data/useWorkspaces';
import { WORKSPACE_TYPE_LABELS, type WorkspaceSummary } from '../data/workspaces';
import { usePageTitle } from '../hooks/usePageTitle';

/** Tâches et conseils montrés à l'accueil ; la suite est dans les plans d'action et la page Conseils. */
const HOME_TASKS = 5;
const HOME_ADVICE = 3;

const scoreFmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const dayFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' });
const auditDay = (a: AuditListItem) => dayFmt.format(new Date(`${(a.completedAt ?? a.periodEnd).slice(0, 10)}T00:00:00Z`));

/** Dernier audit terminé d'un espace : score seulement s'il est publié (jamais 0), type et date. */
export function latestAuditLine(a: AuditListItem): string {
  const score =
    a.globalScore === null ? 'score non publié' : `${scoreFmt.format(a.globalScore)} / 100${a.scoreStatus === 'partial' ? ' (partiel)' : ''}`;
  return `Dernier audit : ${score} · ${AUDIT_TYPE_LABELS[a.type as AuditType] ?? a.type} du ${auditDay(a)}`;
}

function WorkspaceCard({
  workspace,
  sectorLabel,
  latest,
}: {
  workspace: WorkspaceSummary;
  sectorLabel: string | null;
  latest: AuditListItem | null | undefined;
}) {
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
          {latest !== undefined && !workspace.archived ? (
            <div>
              <dt className="sr-only">Dernier audit</dt>
              <dd className="text-fg">{latest ? latestAuditLine(latest) : 'Aucun audit terminé'}</dd>
            </div>
          ) : null}
        </dl>
      </Card>
    </Link>
  );
}

function Tasks({ tasks }: { tasks: readonly OpenTask[] }) {
  const now = new Date();
  const shown = tasks.slice(0, HOME_TASKS);
  return (
    <section aria-labelledby="titre-taches" className="flex flex-col gap-3">
      <h2 id="titre-taches" className="text-h2 font-semibold text-fg">
        À faire
      </h2>
      <ul className="flex flex-col gap-2">
        {shown.map((t) => {
          const content = (
            <>
              <span className="font-medium text-fg">{t.title}</span>
              <span className="text-secondary text-fg-muted">
                {[t.workspaceName, dueLabel(t.dueAt, now), t.status === 'in_progress' ? 'En cours' : null].filter(Boolean).join(' · ')}
              </span>
            </>
          );
          return (
            <li key={t.id}>
              {t.auditId ? (
                <Link to={`/audits/${t.auditId}`} className="flex flex-col gap-1 rounded-button border border-border px-4 py-3 hover:bg-background">
                  {content}
                </Link>
              ) : (
                <div className="flex flex-col gap-1 rounded-button border border-border px-4 py-3">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      {tasks.length > shown.length ? (
        <p className="text-secondary text-fg-muted">Les autres tâches sont dans les plans d’action de vos audits.</p>
      ) : null}
    </section>
  );
}

function Priorities({ items, byAudit }: { items: readonly AdviceItem[]; byAudit: ReadonlyMap<string, AuditListItem> }) {
  return (
    <section aria-labelledby="titre-priorites" className="flex flex-col gap-3">
      <h2 id="titre-priorites" className="text-h2 font-semibold text-fg">
        Conseils prioritaires
      </h2>
      <ul className="flex flex-col gap-2">
        {items.map((r) => (
          <li key={r.id}>
            <Link to={`/audits/${r.auditId}`} className="flex flex-col gap-1 rounded-button border border-border px-4 py-3 hover:bg-background">
              <span className="flex flex-wrap items-center gap-2">
                {r.priorityLevel ? <Badge tone={PRIORITY_TONES[r.priorityLevel]}>{PRIORITY_LABELS[r.priorityLevel]}</Badge> : null}
                <span className="font-medium text-fg">{r.observation}</span>
              </span>
              <span className="text-secondary text-fg-muted">{byAudit.get(r.auditId)?.workspaceName ?? ''}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link to="/conseils" className="text-secondary font-medium text-primary-fg underline underline-offset-4">
        Voir tous les conseils
      </Link>
    </section>
  );
}

/**
 * Accueil connecté : tâches à échéance, conseils prioritaires et espaces avec leur dernier audit. Seules de vraies
 * données sont montrées ; sans audit ni plan, l'accueil reste celui d'un compte qui démarre.
 */
export function HomePage() {
  usePageTitle('Accueil');
  const profile = useProfile();
  const workspaces = useWorkspaces();
  const sectors = useSectors();
  const audits = useAllAudits();
  const tasks = useOpenTasks();
  const latest = useMemo(() => latestAuditPerWorkspace(audits.data ?? []), [audits.data]);
  const byWorkspace = useMemo(() => new Map(latest.map((a) => [a.workspaceId, a])), [latest]);
  const byAudit = useMemo(() => new Map(latest.map((a) => [a.id, a])), [latest]);
  const advice = useAdvice(
    latest.map((a) => a.id),
    audits.isSuccess && latest.length > 0,
  );
  // Conseils à traiter (pas encore dans un plan) de priorité haute ou très haute.
  const priorities = (advice.data ?? [])
    .filter((r) => r.status === 'open' && (r.priorityLevel === 'very_high' || r.priorityLevel === 'high'))
    .slice(0, HOME_ADVICE);
  const clients = profile.data?.accountMode === 'smm' || profile.data?.accountMode === 'agency';
  const sectorLabel = (id: string | null) => sectors.data?.find((s) => s.id === id)?.label ?? null;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1 font-bold text-fg">{profile.data?.displayName ? `Bonjour ${profile.data.displayName}` : 'Bonjour'}</h1>
        <p className="text-fg-muted">Votre stratégie digitale, intelligemment.</p>
      </div>
      {tasks.data && tasks.data.length > 0 ? <Tasks tasks={tasks.data} /> : null}
      {tasks.isLoadingError ? (
        <Alert
          tone="danger"
          title="Tâches indisponibles"
          action={
            <Button variant="secondary" size="sm" icon={<RefreshCw aria-hidden className="size-5" />} onClick={() => void tasks.refetch()}>
              Réessayer
            </Button>
          }
        >
          {dataErrorMessage(tasks.error)}
        </Alert>
      ) : null}
      {priorities.length > 0 ? <Priorities items={priorities} byAudit={byAudit} /> : null}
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
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {workspaces.data.map((w) => (
              <li key={w.id}>
                <WorkspaceCard
                  workspace={w}
                  sectorLabel={sectorLabel(w.sectorId)}
                  latest={audits.data ? (byWorkspace.get(w.id) ?? null) : undefined}
                />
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
