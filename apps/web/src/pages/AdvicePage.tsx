import { IconTile } from '../components/visual';
import type { AuditType } from '@strateo/audit-engine';
import { Lightbulb } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AUDIT_TYPE_LABELS } from '../audit/draft';
import { EFFORT_LABELS, PRIORITY_LABELS, RECOMMENDATION_STATUS_FILTER_LABELS } from '../audit/labels';
import { Button, EmptyState, ErrorState, LoadingState, SelectField, type SelectOption } from '../components/ui';
import {
  filterAdvice,
  hasFilters,
  latestAuditPerWorkspace,
  NO_ADVICE_FILTERS,
  workspaceFilterOptions,
  type AdviceFilters,
} from '../data/audit-lists';
import type { AuditListItem } from '../data/audits';
import { dataErrorMessage } from '../data/messages';
import { useAdvice, useAllAudits } from '../data/useAudits';
import { RecommendationItem } from '../features/advice/RecommendationItem';
import { usePageTitle } from '../hooks/usePageTitle';

const options = <K extends string>(all: string, labels: Readonly<Record<K, string>>): SelectOption[] => [
  { value: '', label: all },
  ...Object.entries<string>(labels).map(([value, label]) => ({ value, label })),
];

const PRIORITY_OPTIONS = options('Toutes les priorités', PRIORITY_LABELS);
const EFFORT_OPTIONS = options('Tous les efforts', EFFORT_LABELS);
const STATUS_OPTIONS = options('Tous les états', RECOMMENDATION_STATUS_FILTER_LABELS);

const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const auditDay = (a: AuditListItem) => dateFmt.format(new Date(`${(a.completedAt ?? a.periodEnd).slice(0, 10)}T00:00:00Z`));

/**
 * Conseils du dernier audit terminé de chaque espace actif, du plus prioritaire au moins prioritaire, filtrables.
 * Chaque conseil renvoie à l'audit qui le justifie (preuves, critères, plan d'action).
 */
export function AdvicePage() {
  usePageTitle('Conseils');
  const audits = useAllAudits();
  const latest = useMemo(() => latestAuditPerWorkspace(audits.data ?? []), [audits.data]);
  const advice = useAdvice(
    latest.map((a) => a.id),
    audits.isSuccess && latest.length > 0,
  );
  const [filters, setFilters] = useState<AdviceFilters>(NO_ADVICE_FILTERS);
  const byAudit = useMemo(() => new Map(latest.map((a) => [a.id, a])), [latest]);
  const shown = useMemo(() => filterAdvice(advice.data ?? [], filters), [advice.data, filters]);
  const workspaceOptions = useMemo(() => workspaceFilterOptions(latest), [latest]);
  const set = (patch: Partial<AdviceFilters>) => setFilters({ ...filters, ...patch });

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-3 text-h1 font-bold text-fg">
          <IconTile icon={Lightbulb} tone="yellow" size="lg" />
          Conseils
        </h1>
        <p className="text-fg-muted">
          Les recommandations du dernier audit de chaque espace, de la plus prioritaire à la moins prioritaire. Chacune est justifiée par les données
          de son audit ; aucune ne garantit de résultat.
        </p>
      </div>

      {audits.isPending || (advice.isPending && advice.fetchStatus !== 'idle') ? <LoadingState label="Chargement des conseils…" /> : null}
      {audits.isLoadingError ? (
        <ErrorState titleAs="h2" title="Conseils indisponibles" description={dataErrorMessage(audits.error)} onRetry={() => void audits.refetch()} />
      ) : null}
      {advice.isLoadingError ? (
        <ErrorState titleAs="h2" title="Conseils indisponibles" description={dataErrorMessage(advice.error)} onRetry={() => void advice.refetch()} />
      ) : null}

      {audits.data && latest.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          titleAs="h2"
          title="Aucun conseil pour l’instant"
          description="Les conseils apparaissent après un premier audit terminé. Ils sont tirés de vos données, jamais génériques."
          action={
            <Button asChild>
              <Link to="/audits">Lancer un audit</Link>
            </Button>
          }
        />
      ) : null}

      {advice.data && advice.data.length === 0 ? (
        <p className="text-fg-muted">Les derniers audits n’ont produit aucune recommandation justifiable par leurs données.</p>
      ) : null}

      {advice.data && advice.data.length > 0 ? (
        <section aria-labelledby="titre-conseils" className="flex flex-col gap-4">
          <h2 id="titre-conseils" className="sr-only">
            Liste des conseils
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {workspaceOptions.length > 2 ? (
              <SelectField
                label="Espace"
                value={filters.workspaceId}
                onChange={(e) => set({ workspaceId: e.target.value })}
                options={workspaceOptions}
              />
            ) : null}
            <SelectField
              label="Priorité"
              value={filters.priority}
              onChange={(e) => set({ priority: e.target.value as AdviceFilters['priority'] })}
              options={PRIORITY_OPTIONS}
            />
            <SelectField
              label="Effort"
              value={filters.effort}
              onChange={(e) => set({ effort: e.target.value as AdviceFilters['effort'] })}
              options={EFFORT_OPTIONS}
            />
            <SelectField
              label="État"
              value={filters.status}
              onChange={(e) => set({ status: e.target.value as AdviceFilters['status'] })}
              options={STATUS_OPTIONS}
            />
          </div>
          <p aria-live="polite" className="text-secondary text-fg-muted">
            {shown.length === 0
              ? 'Aucun conseil ne correspond à ces filtres.'
              : `${shown.length} conseil${shown.length > 1 ? 's' : ''}${hasFilters(filters) ? ' correspondant aux filtres' : ''}`}
          </p>
          {shown.length === 0 ? (
            <div>
              <Button variant="secondary" onClick={() => setFilters(NO_ADVICE_FILTERS)}>
                Effacer les filtres
              </Button>
            </div>
          ) : null}
          <ol className="flex flex-col gap-3">
            {shown.map((r) => {
              const a = byAudit.get(r.auditId);
              return (
                <RecommendationItem
                  key={r.id}
                  r={r}
                  footer={
                    a ? (
                      <Link to={`/audits/${a.id}`} className="text-secondary font-medium text-primary-fg underline underline-offset-4">
                        {a.workspaceName} · {AUDIT_TYPE_LABELS[a.type as AuditType] ?? a.type} du {auditDay(a)}
                      </Link>
                    ) : null
                  }
                />
              );
            })}
          </ol>
          <p className="text-secondary text-fg-muted">
            Pour transformer des conseils en tâches datées, ouvrez leur audit et créez son plan d’action.
          </p>
        </section>
      ) : null}
    </div>
  );
}
