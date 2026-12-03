import type { AuditType } from '@strateo/audit-engine';
import {
  Archive,
  ArrowRight,
  Building2,
  CircleCheckBig,
  ClipboardList,
  ClipboardPlus,
  LifeBuoy,
  Lightbulb,
  MapPin,
  RefreshCw,
  UserRound,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { AUDIT_TYPE_LABELS } from '../audit/draft';
import { PRIORITY_LABELS, PRIORITY_TONES } from '../audit/labels';
import { criterionDimension } from '../audit/framework';
import { dimensionVisual } from '../audit/dimension-visuals';
import { Alert, Badge, Button, Card, ErrorState, Skeleton } from '../components/ui';
import { canonicalPlatform, IconTile, ScoreRing, SocialIcon, WorkspaceAvatar, type Tone } from '../components/visual';
import { IllustrationGrowth } from '../components/visual/illustrations';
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
const dayFmt = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});
const auditDay = (a: AuditListItem) => dayFmt.format(new Date(`${(a.completedAt ?? a.periodEnd).slice(0, 10)}T00:00:00Z`));

/** Dernier audit terminé d'un espace : score seulement s'il est publié (jamais 0), type et date. */
export function latestAuditLine(a: AuditListItem): string {
  const score =
    a.globalScore === null
      ? 'score non publié'
      : `${scoreFmt.format(a.globalScore)} / 100${a.scoreStatus === 'partial' ? ' (partiel)' : ''}`;
  return `Dernier audit : ${score} · ${AUDIT_TYPE_LABELS[a.type as AuditType] ?? a.type} du ${auditDay(a)}`;
}

function WorkspaceCard({
  workspace,
  sectorLabel,
  latest,
  platforms,
}: {
  workspace: WorkspaceSummary;
  sectorLabel: string | null;
  latest: AuditListItem | null | undefined;
  platforms: readonly string[];
}) {
  const place = [workspace.city, countryByCode(workspace.country)?.label ?? workspace.country].filter(Boolean).join(', ');
  return (
    <Link to={`/espaces/${workspace.id}`} className="block h-full rounded-card focus-visible:outline-2">
      <Card className="st-link-card flex h-full gap-4 p-5">
        <WorkspaceAvatar name={workspace.name} size={52} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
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
          {platforms.length > 0 ? (
            <p className="flex items-center gap-1">
              <span className="sr-only">Réseaux audités : {platforms.join(', ')}</span>
              {platforms.map((p) => (
                <SocialIcon key={p} platform={p} size={24} />
              ))}
            </p>
          ) : null}
        </div>
        {latest ? <ScoreRing score={latest.globalScore} size={56} className="self-center" decorative /> : null}
      </Card>
    </Link>
  );
}

type QuickAction = { to: string; label: string; icon: LucideIcon; tone: Tone };

/** Raccourcis de l'accueil : uniquement des écrans existants (fonctions futures masquées). */
function QuickActions({ actions }: { actions: readonly QuickAction[] }) {
  return (
    <nav aria-label="Raccourcis">
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {actions.map((a) => (
          <li key={a.to + a.label}>
            <Link
              to={a.to}
              className="st-raised st-link-card flex h-full flex-col items-center gap-2 rounded-card border border-border bg-surface px-2 py-4 text-center"
            >
              <IconTile icon={a.icon} tone={a.tone} size="lg" />
              <span className="text-secondary font-medium text-fg">{a.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const scoreAvg = (items: readonly AuditListItem[]): number | null => {
  const scores = items.map((a) => a.globalScore).filter((v): v is number => v !== null);
  return scores.length === 0 ? null : scores.reduce((a, b) => a + b, 0) / scores.length;
};

/**
 * En-tête de l'accueil : dernier score publié (entreprise) ou portefeuille (clients, audits, moyenne des derniers
 * scores publiés). Sans audit, une illustration et l'invitation à en réaliser un : jamais de chiffre fictif.
 */
function Hero({
  clients,
  workspaces,
  latest,
  auditCount,
  newAuditTo,
}: {
  clients: boolean;
  workspaces: readonly WorkspaceSummary[];
  latest: readonly AuditListItem[];
  auditCount: number;
  newAuditTo: string;
}) {
  const active = workspaces.filter((w) => !w.archived);
  const own = clients ? null : (latest.find((a) => a.workspaceId === active[0]?.id) ?? null);
  const score = clients ? scoreAvg(latest.filter((a) => !a.workspaceArchived)) : (own?.globalScore ?? null);
  const empty = latest.length === 0;
  return (
    <section aria-labelledby="titre-synthese" className="st-hero relative overflow-hidden rounded-[24px] p-6 sm:p-8">
      <div className="relative flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2">
          <h2 id="titre-synthese" className="text-h2 font-semibold">
            {clients ? 'Mon portefeuille clients' : 'Stratéo Score'}
          </h2>
          {clients ? (
            <p className="text-white/85">
              {active.length} {active.length > 1 ? 'clients actifs' : 'client actif'} · {auditCount} {auditCount > 1 ? 'audits' : 'audit'}
            </p>
          ) : own ? (
            <p className="text-white/85">{latestAuditLine(own).replace('Dernier audit : ', 'Dernier audit · ')}</p>
          ) : null}
          {empty ? (
            <p className="max-w-sm text-white/85">Réalisez un premier audit pour découvrir vos forces, vos faiblesses et vos priorités.</p>
          ) : clients ? (
            <p className="text-secondary text-white/75">Moyenne des derniers scores publiés de vos clients actifs.</p>
          ) : null}
          <Link
            to={newAuditTo}
            className="mt-2 inline-flex min-h-12 items-center gap-2 self-start rounded-button bg-white px-5 font-semibold text-[#3B2BB8] shadow-lg"
          >
            <ClipboardPlus aria-hidden className="size-5" />
            {empty ? 'Réaliser un audit' : 'Nouvel audit'}
          </Link>
        </div>
        {empty ? (
          <IllustrationGrowth className="max-w-[260px] self-center" />
        ) : (
          <div className="self-center rounded-full bg-[#141B36]/80 p-2 shadow-[0_0_40px_rgb(89_223_190/0.35)]">
            <ScoreRing score={score} size={128} stroke={12} onDark label={score === null ? 'Score non disponible' : undefined} />
          </div>
        )}
      </div>
    </section>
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
                <Link
                  to={`/audits/${t.auditId}`}
                  className="st-raised st-link-card flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3"
                >
                  <IconTile icon={CircleCheckBig} tone="mint" variant="soft" size="sm" />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">{content}</span>
                  <ArrowRight aria-hidden className="size-5 text-fg-muted" />
                </Link>
              ) : (
                <div className="st-raised flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3">
                  <IconTile icon={CircleCheckBig} tone="mint" variant="soft" size="sm" />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">{content}</span>
                </div>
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
        {items.map((r) => {
          const v = dimensionVisual(r.criterionId ? criterionDimension(r.criterionId) : null);
          return (
            <li key={r.id}>
              <Link
                to={`/audits/${r.auditId}`}
                className="st-raised st-link-card flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3"
              >
                <IconTile icon={v.icon} tone={v.tone} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-medium text-fg">{r.observation}</span>
                  <span className="flex flex-wrap items-center gap-2 text-secondary text-fg-muted">
                    {r.priorityLevel ? <Badge tone={PRIORITY_TONES[r.priorityLevel]}>{PRIORITY_LABELS[r.priorityLevel]}</Badge> : null}
                    {byAudit.get(r.auditId)?.workspaceName ?? ''}
                  </span>
                </span>
                <ArrowRight aria-hidden className="size-5 text-fg-muted" />
              </Link>
            </li>
          );
        })}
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
  const platformsOf = (workspaceId: string) => [
    ...new Set((audits.data ?? []).filter((a) => a.workspaceId === workspaceId && a.platform).map((a) => canonicalPlatform(a.platform as string))),
  ];
  const activeWorkspaces = (workspaces.data ?? []).filter((w) => !w.archived);
  const newAuditTo =
    !clients && activeWorkspaces.length === 1 ? `/espaces/${activeWorkspaces[0]?.id}/audits/nouveau` : clients ? '/clients' : '/audits';
  const actions: QuickAction[] = [
    { to: '/audits', label: 'Mes audits', icon: ClipboardList, tone: 'blue' },
    { to: '/conseils', label: 'Conseils', icon: Lightbulb, tone: 'yellow' },
    { to: '/outils', label: 'Outils', icon: Wrench, tone: 'mint' },
    clients
      ? { to: '/clients', label: 'Clients', icon: Users, tone: 'pink' }
      : {
          to: activeWorkspaces[0] ? `/espaces/${activeWorkspaces[0].id}` : '/profil',
          label: 'Mon espace',
          icon: Building2,
          tone: 'pink',
        },
    { to: '/aide', label: 'Aide', icon: LifeBuoy, tone: 'blue' },
    { to: '/profil', label: 'Profil', icon: UserRound, tone: 'violet' },
  ];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1 font-bold text-fg">
          {profile.data?.displayName ? `Bonjour ${profile.data.displayName}` : 'Bonjour'} <span aria-hidden>👋</span>
        </h1>
        <p className="text-fg-muted">Suivez, analysez et améliorez votre présence digitale.</p>
      </div>
      {workspaces.data && audits.data ? (
        <Hero clients={clients} workspaces={workspaces.data} latest={latest} auditCount={audits.data.length} newAuditTo={newAuditTo} />
      ) : workspaces.isPending || audits.isPending ? (
        <Skeleton className="h-48 w-full rounded-[24px]" />
      ) : null}
      <QuickActions actions={actions} />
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
                  platforms={platformsOf(w.id)}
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
    </div>
  );
}
