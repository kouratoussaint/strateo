import type { ReactNode } from 'react';
import { criterionLabel } from '../../audit/framework';
import { BASIS_LABELS, EFFORT_LABELS, formatFcfa, PRIORITY_LABELS, PRIORITY_TONES, RECOMMENDATION_STATUS_LABELS } from '../../audit/labels';
import { Badge } from '../../components/ui';
import type { StoredRecommendation } from '../../data/audits';

/** Une recommandation : priorité, constat, action, effort, coût, indicateur, base et critère (résultats et Conseils). */
export function RecommendationItem({ r, footer }: { r: StoredRecommendation; footer?: ReactNode }) {
  return (
    <li className="flex flex-col gap-2 rounded-button border border-border p-4">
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
          r.basis ? `Fondé sur : ${BASIS_LABELS[r.basis] ?? r.basis}` : null,
          r.criterionId ? `Critère : ${criterionLabel(r.criterionId)}` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {footer}
    </li>
  );
}
