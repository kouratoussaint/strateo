import type { StoredRecommendation } from '../data/audits';
import { DUE_DAYS, type NewPlan, type PriorityLevel } from '../data/plans';

export const PLAN_TITLE = 'Plan d’action sur 30 jours';
export const PLAN_HORIZON_DAYS = 30;

/**
 * Plan d'action construit à partir des recommandations retenues : une tâche par recommandation, échéance selon
 * la priorité (très haute 7 j, haute 14 j, moyenne 21 j, basse 30 j), dans l'ordre de priorité.
 */
export function planFromRecommendations(args: {
  planId: string;
  workspaceId: string;
  auditId: string;
  recommendations: readonly StoredRecommendation[];
  selected: ReadonlySet<string>;
  nowMs: number;
  newId: () => string;
}): NewPlan {
  const tasks = args.recommendations
    .filter((r) => args.selected.has(r.id))
    .map((r) => {
      const level: PriorityLevel = r.priorityLevel ?? 'low';
      const due = new Date(args.nowMs + DUE_DAYS[level] * 86_400_000);
      due.setUTCHours(12, 0, 0, 0);
      const description = [r.action, r.kpi ? `Indicateur de suivi : ${r.kpi}` : null].filter(Boolean).join('\n');
      return {
        id: args.newId(),
        recommendationId: r.id,
        title: r.observation.slice(0, 300),
        description: description.slice(0, 2000) || null,
        priorityLevel: r.priorityLevel,
        dueAt: due.toISOString(),
      };
    });
  return { id: args.planId, workspaceId: args.workspaceId, auditId: args.auditId, title: PLAN_TITLE, horizonDays: PLAN_HORIZON_DAYS, tasks };
}
