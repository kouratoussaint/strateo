import { ArrowLeft, Info } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { AUDIT_TYPE_LABELS } from '../audit/draft';
import { criterionDimension, criterionLabel, DIMENSION_LABELS } from '../audit/framework';
import { EVIDENCE_SOURCE_LABELS } from '../audit/labels';
import { Alert, Badge, Card, ErrorState, LoadingState, ScoreGauge } from '../components/ui';
import type { AuditDetail, StoredCriterion } from '../data/audits';
import { dataErrorMessage } from '../data/messages';
import { useAudit } from '../data/useAudits';
import { useWorkspaceDetail } from '../data/useWorkspaceDetail';
import { canWrite } from '../data/workspace-detail';
import { RecommendationItem } from '../features/advice/RecommendationItem';
import { PlanSection } from '../features/plan/PlanSection';
import { ReportButton } from '../features/report/ReportButton';
import { ComparisonSection } from '../features/history/ComparisonSection';
import { DeleteAudit } from '../features/history/DeleteAudit';
import { useProfile } from '../data/useProfile';
import { usePlanForAudit } from '../data/usePlans';
import { usePageTitle } from '../hooks/usePageTitle';
import type { ScoreStatus } from '@strateo/score-engine';
import type { AuditType } from '@strateo/audit-engine';

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const fmtDate = (iso: string) => dateFmt.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

function CriterionStatus({ c }: { c: StoredCriterion }) {
  if (c.status === 'evaluated') return <span className="font-medium text-fg">{nf.format(c.score ?? 0)} / 100</span>;
  if (c.status === 'unavailable') return <Badge tone="neutral">N/D</Badge>;
  return <Badge tone="neutral">N/A</Badge>;
}

/** Nombre de recommandations affichées d'emblée ; les suivantes sont repliées (ADR-0054). */
const TOP_RECOMMENDATIONS = 5;

function Criteria({ audit }: { audit: AuditDetail }) {
  const evaluated = audit.criteria.filter((c) => c.status === 'evaluated');
  const unavailable = audit.criteria.filter((c) => c.status === 'unavailable');
  const groups = new Map<string, StoredCriterion[]>();
  for (const c of evaluated) {
    const d = criterionDimension(c.criterionId) ?? 'autre';
    groups.set(d, [...(groups.get(d) ?? []), c]);
  }
  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-h3 font-semibold text-fg">Critères analysés</h2>
      <p className="text-secondary text-fg-muted">
        Chaque note indique ce qui a été observé. Les critères hors du périmètre de cet audit ne sont pas affichés.
      </p>
      {evaluated.length === 0 ? <p className="text-fg-muted">Aucun critère n’a pu être noté avec les données fournies.</p> : null}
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
      {unavailable.length > 0 ? (
        <details className="flex flex-col gap-2 rounded-button border border-border p-3">
          <summary className="cursor-pointer font-semibold text-fg">Non évalué faute de données ({unavailable.length})</summary>
          <p className="mt-2 text-secondary text-fg-muted">
            N/D : donnée non disponible, jamais comptée comme 0. Fournissez ces éléments au prochain audit pour que ces critères soient notés.
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {unavailable.map((c) => (
              <li key={c.criterionId} className="flex flex-col gap-1 px-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-fg">
                    {criterionLabel(c.criterionId)}
                    <span className="text-secondary text-fg-muted"> · {DIMENSION_LABELS[criterionDimension(c.criterionId) ?? ''] ?? ''}</span>
                  </span>
                  <Badge tone="neutral">N/D</Badge>
                </div>
                <p className="text-secondary text-fg-muted">{c.justification ?? 'Donnée non fournie dans cet audit.'}</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Card>
  );
}

function Recommendations({ audit }: { audit: AuditDetail }) {
  const list = audit.recommendations;
  const top = list.slice(0, TOP_RECOMMENDATIONS);
  const rest = list.slice(TOP_RECOMMENDATIONS);
  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-h3 font-semibold text-fg">Priorités ({list.length})</h2>
      {list.length === 0 ? <p className="text-fg-muted">Aucune recommandation ne peut être justifiée par les données de cet audit.</p> : null}
      <ol className="flex flex-col gap-3">
        {top.map((r) => (
          <RecommendationItem key={r.id} r={r} />
        ))}
      </ol>
      {rest.length > 0 ? (
        <details className="rounded-button border border-border p-3">
          <summary className="cursor-pointer font-semibold text-fg">
            {rest.length === 1 ? 'Voir l’autre recommandation' : `Voir les ${rest.length} autres recommandations`}
          </summary>
          <ol start={TOP_RECOMMENDATIONS + 1} className="mt-3 flex flex-col gap-3">
            {rest.map((r) => (
              <RecommendationItem key={r.id} r={r} />
            ))}
          </ol>
        </details>
      ) : null}
    </Card>
  );
}

/** Résultat d'un audit enregistré : score, priorités, critères, plan, évolution, sources et limites (ADR-0054). */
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
  const withoutData = dims.filter((d) => d.score === null).map((d) => DIMENSION_LABELS[d.dimensionId] ?? d.dimensionId);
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
        {a.globalScore === null ? (
          <Alert tone="info" icon={Info} title="Score global non calculé">
            Les données fournies ne couvrent pas assez de critères pour un score fiable
            {withoutData.length > 0 ? ` ; ajoutez des données pour : ${withoutData.join(', ')}` : ''}. Les scores par dimension et les priorités
            ci-dessous restent valables.
          </Alert>
        ) : null}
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
                  <td className={d.score === null ? 'py-2 text-fg-muted' : 'py-2 text-h3 font-semibold text-fg'}>
                    {d.score === null ? 'N/D' : `${nf.format(d.score)} / 100`}
                  </td>
                  <td className="py-2 text-fg">{d.coverage === null ? 'N/D' : `${nf.format(d.coverage)} %`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </Card>

      <Recommendations audit={a} />

      <Criteria audit={a} />

      <PlanSection audit={a} editable={workspace.data ? canWrite(workspace.data) : false} />

      <ComparisonSection audit={a} />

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
