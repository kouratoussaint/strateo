import { ArrowLeft, Info } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { AUDIT_TYPE_LABELS } from '../audit/draft';
import { criterionDimension, criterionLabel, DIMENSION_LABELS } from '../audit/framework';
import { BASIS_LABELS, EFFORT_LABELS, EVIDENCE_SOURCE_LABELS, formatFcfa, PRIORITY_LABELS, PRIORITY_TONES } from '../audit/labels';
import { Alert, Badge, Card, ErrorState, LoadingState, ScoreGauge } from '../components/ui';
import type { AuditDetail, StoredCriterion } from '../data/audits';
import { dataErrorMessage } from '../data/messages';
import { useAudit } from '../data/useAudits';
import { useWorkspaceDetail } from '../data/useWorkspaceDetail';
import { canWrite } from '../data/workspace-detail';
import { PlanSection } from '../features/plan/PlanSection';
import { ReportButton } from '../features/report/ReportButton';
import { ComparisonSection } from '../features/history/ComparisonSection';
import { DeleteAudit } from '../features/history/DeleteAudit';
import { useProfile } from '../data/useProfile';
import { usePlanForAudit } from '../data/usePlans';
import { usePageTitle } from '../hooks/usePageTitle';
import type { ScoreStatus } from '@strateo/score-engine';
import type { AuditType } from '@strateo/audit-engine';

const RECOMMENDATION_STATUS_LABELS: Readonly<Record<'accepted' | 'dismissed' | 'done', string>> = {
  accepted: 'Retenue dans le plan',
  dismissed: 'Écartée',
  done: 'Réalisée',
};

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const fmtDate = (iso: string) => dateFmt.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

function CriterionStatus({ c }: { c: StoredCriterion }) {
  if (c.status === 'evaluated') return <span className="font-medium text-fg">{nf.format(c.score ?? 0)} / 100</span>;
  if (c.status === 'unavailable') return <Badge tone="neutral">N/D</Badge>;
  return <Badge tone="neutral">N/A</Badge>;
}

function Criteria({ audit }: { audit: AuditDetail }) {
  const inScope = audit.criteria.filter((c) => c.status !== 'not_applicable');
  const groups = new Map<string, StoredCriterion[]>();
  for (const c of inScope) {
    const d = criterionDimension(c.criterionId) ?? 'autre';
    groups.set(d, [...(groups.get(d) ?? []), c]);
  }
  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-h3 font-semibold text-fg">Critères analysés</h2>
      <p className="text-secondary text-fg-muted">
        N/D : donnée non disponible (jamais comptée comme 0). Les critères hors du périmètre de cet audit ne sont pas affichés.
      </p>
      {[...groups.entries()].map(([dim, list]) => (
        <section key={dim} className="flex flex-col gap-2" aria-labelledby={`dim-${dim}`}>
          <h3 id={`dim-${dim}`} className="font-semibold text-fg">
            {DIMENSION_LABELS[dim] ?? dim}
          </h3>
          <ul className="flex flex-col gap-2">
            {list.map((c) => (
              <li key={c.criterionId} className="flex flex-col gap-1 rounded-button border border-border px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-fg">{criterionLabel(c.criterionId)}</span>
                  <CriterionStatus c={c} />
                </div>
                {c.justification ? <p className="text-secondary text-fg-muted">{c.justification}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Card>
  );
}

/** Résultat d'un audit enregistré : score, dimensions, recommandations priorisées, critères, sources et limites. */
export function AuditPage() {
  const { id = '' } = useParams();
  const audit = useAudit(id);
  const workspace = useWorkspaceDetail(audit.data?.workspaceId ?? '');
  const plan = usePlanForAudit(id);
  const profile = useProfile();
  usePageTitle('Résultat de l’audit');

  if (audit.isPending) return <LoadingState label="Chargement de l’audit…" />;
  if (audit.isLoadingError) {
    return <ErrorState titleAs="h1" title="Audit indisponible" description={dataErrorMessage(audit.error)} onRetry={() => void audit.refetch()} />;
  }
  const a = audit.data;
  const dims = a.dimensions.filter((d) => !d.excluded);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link to={`/espaces/${a.workspaceId}`} className="inline-flex items-center gap-1 text-secondary text-primary-fg underline underline-offset-4">
          <ArrowLeft aria-hidden className="size-4" /> {workspace.data?.name ?? 'Espace'}
        </Link>
        <h1 className="text-h1 font-bold text-fg">{AUDIT_TYPE_LABELS[a.type as AuditType] ?? a.type}</h1>
        <p className="text-fg-muted">
          {a.platform ?? 'Réseau non précisé'} · du {fmtDate(a.periodStart)} au {fmtDate(a.periodEnd)}
          {a.completedAt ? ` · réalisé le ${fmtDate(a.completedAt)}` : ''}
        </p>
        <ReportButton audit={a} plan={plan.data} workspace={workspace.data} preparedBy={profile.data?.displayName ?? null} />
      </div>

      <Card className="flex flex-col gap-4 p-6">
        <h2 className="text-h3 font-semibold text-fg">Stratéo Score</h2>
        <ScoreGauge score={a.globalScore} coverage={a.coverage} status={(a.scoreStatus ?? 'unavailable') as ScoreStatus} reliability={a.reliability} />
        {dims.length > 0 ? (
          <table className="w-full text-left">
            <caption className="sr-only">Score par dimension</caption>
            <thead>
              <tr className="text-secondary text-fg-muted">
                <th scope="col" className="py-1 font-medium">Dimension</th>
                <th scope="col" className="py-1 font-medium">Score</th>
                <th scope="col" className="py-1 font-medium">Couverture</th>
              </tr>
            </thead>
            <tbody>
              {dims.map((d) => (
                <tr key={d.dimensionId} className="border-t border-border">
                  <th scope="row" className="py-2 font-normal text-fg">{DIMENSION_LABELS[d.dimensionId] ?? d.dimensionId}</th>
                  <td className="py-2 text-fg">{d.score === null ? 'N/D' : `${nf.format(d.score)} / 100`}</td>
                  <td className="py-2 text-fg">{d.coverage === null ? 'N/D' : `${nf.format(d.coverage)} %`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-4 p-6">
        <h2 className="text-h3 font-semibold text-fg">Recommandations ({a.recommendations.length})</h2>
        {a.recommendations.length === 0 ? <p className="text-fg-muted">Aucune recommandation ne peut être justifiée par les données de cet audit.</p> : null}
        <ol className="flex flex-col gap-3">
          {a.recommendations.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-button border border-border p-4">
              <div className="flex flex-wrap items-center gap-2">
                {r.priorityLevel ? <Badge tone={PRIORITY_TONES[r.priorityLevel]}>{PRIORITY_LABELS[r.priorityLevel]}</Badge> : null}
                <span className="font-semibold text-fg">{r.observation}</span>
                {r.status !== 'open' ? <Badge tone="success">{RECOMMENDATION_STATUS_LABELS[r.status]}</Badge> : null}
              </div>
              <p className="text-fg">{r.action}</p>
              <p className="text-secondary text-fg-muted">
                {[
                  r.effort ? EFFORT_LABELS[r.effort] : null,
                  formatFcfa(r.costFcfa),
                  r.kpi ? `Indicateur de suivi : ${r.kpi}` : null,
                  r.basis ? `Base : ${BASIS_LABELS[r.basis] ?? r.basis}` : null,
                  r.criterionId ? `Critère : ${criterionLabel(r.criterionId)}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </li>
          ))}
        </ol>
      </Card>

      <PlanSection audit={a} editable={workspace.data ? canWrite(workspace.data) : false} />

      <ComparisonSection audit={a} />

      <Criteria audit={a} />

      <Card className="flex flex-col gap-3 p-6">
        <h2 className="text-h3 font-semibold text-fg">Sources et limites</h2>
        <ul className="flex flex-col gap-2">
          {a.evidence.map((e) => (
            <li key={e.id} className="text-fg">
              {e.provenance} <span className="text-secondary text-fg-muted">({EVIDENCE_SOURCE_LABELS[e.source] ?? e.source})</span>
            </li>
          ))}
        </ul>
        <Alert tone="info" icon={Info} title="Méthode">
          Analyse déterministe Stratéo Core (référentiel {a.frameworkVersion}, moteur {a.engineVersion ?? 'non précisé'}), sans intelligence
          artificielle. Le score ne mesure que les critères observables avec les données fournies ; il ne garantit ni ventes ni résultats.
        </Alert>
      </Card>

      {workspace.data && canWrite(workspace.data) ? <DeleteAudit auditId={a.id} workspaceId={a.workspaceId} /> : null}
    </div>
  );
}
