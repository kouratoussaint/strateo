import type { ReactNode } from 'react';
import { dimensionVisual } from '../../audit/dimension-visuals';
import { criterionDimension, criterionLabel } from '../../audit/framework';
import { BASIS_LABELS, EFFORT_LABELS, formatFcfa, PRIORITY_LABELS, PRIORITY_TONES, RECOMMENDATION_STATUS_LABELS } from '../../audit/labels';
import { Badge } from '../../components/ui';
import { IconTile } from '../../components/visual';
import type { StoredRecommendation } from '../../data/audits';

/** Une recommandation : priorité, constat, action, effort, coût, indicateur, base et critère (résultats et Conseils). */
export function RecommendationItem({ r, footer }: { r: StoredRecommendation; footer?: ReactNode }) {
  const visual = dimensionVisual(r.criterionId ? criterionDimension(r.criterionId) : null);
  return (
    <li className="flex gap-3 rounded-card border border-border bg-background/40 p-4">
      <IconTile icon={visual.icon} tone={visual.tone} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-fg">{r.observation}</span>
          {r.priorityLevel ? <Badge tone={PRIORITY_TONES[r.priorityLevel]}>{PRIORITY_LABELS[r.priorityLevel]}</Badge> : null}
          {r.status !== 'open' ? <Badge tone="success">{RECOMMENDATION_STATUS_LABELS[r.status]}</Badge> : null}
        </div>
        <p className="text-fg">{r.action}</p>
        <p className="text-secondary text-fg-muted">
          {[
            r.effort ? EFFORT_LABELS[r.effort] : null,
            formatFcfa(r.costFcfa),
            r.kpi ? `Indicateur de suivi : ${r.kpi}` : null,
            r.basis ? `Fondé sur : ${BASIS_LABELS[r.basis] ?? r.basis}` : null,
            r.criterionId ? `Critère : ${criterionLabel(r.criterionId)}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {footer}
      </div>
    </li>
  );
}
