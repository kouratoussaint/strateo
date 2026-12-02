import type { SelectOption } from '../components/ui';
import type { AdviceItem, AuditListItem, AuditStatus, StoredRecommendation } from './audits';

/** Audits dont les résultats sont enregistrés (les autres états ne produisent pas de conseils). */
const FINISHED: ReadonlySet<AuditStatus> = new Set<AuditStatus>(['completed', 'partial']);

const finishedAt = (a: AuditListItem): number => Date.parse(a.completedAt ?? `${a.periodEnd}T00:00:00Z`);

/**
 * Dernier audit terminé de chaque espace actif : c'est la base de la page Conseils (les conseils d'un audit plus
 * ancien sont remplacés par ceux du suivant). Résultat trié par nom d'espace.
 */
export function latestAuditPerWorkspace(list: readonly AuditListItem[]): AuditListItem[] {
  const latest = new Map<string, AuditListItem>();
  for (const a of list) {
    if (a.workspaceArchived || !FINISHED.has(a.status)) continue;
    const previous = latest.get(a.workspaceId);
    if (!previous || finishedAt(a) > finishedAt(previous)) latest.set(a.workspaceId, a);
  }
  return [...latest.values()].sort((a, b) => a.workspaceName.localeCompare(b.workspaceName, 'fr'));
}

/** Espaces présents dans une liste d'audits, pour le filtre « Espace » (« Tous les espaces » en premier). */
export function workspaceFilterOptions(list: readonly Pick<AuditListItem, 'workspaceId' | 'workspaceName'>[]): SelectOption[] {
  const names = new Map<string, string>();
  for (const a of list) names.set(a.workspaceId, a.workspaceName);
  return [
    { value: '', label: 'Tous les espaces' },
    ...[...names.entries()].sort((a, b) => a[1].localeCompare(b[1], 'fr')).map(([value, label]) => ({ value, label })),
  ];
}

/** Filtres de la page Audits ; une valeur vide signifie « tous ». */
export type AuditFilters = { readonly workspaceId: string; readonly type: string };

export const NO_AUDIT_FILTERS: AuditFilters = { workspaceId: '', type: '' };

export function filterAudits<T extends AuditListItem>(list: readonly T[], f: AuditFilters): T[] {
  return list.filter((a) => (!f.workspaceId || a.workspaceId === f.workspaceId) && (!f.type || a.type === f.type));
}

/** Filtres de la page Conseils ; une valeur vide signifie « tous ». */
export type AdviceFilters = {
  readonly workspaceId: string;
  readonly priority: '' | NonNullable<StoredRecommendation['priorityLevel']>;
  readonly effort: '' | NonNullable<StoredRecommendation['effort']>;
  readonly status: '' | StoredRecommendation['status'];
};

export const NO_ADVICE_FILTERS: AdviceFilters = { workspaceId: '', priority: '', effort: '', status: '' };

export function filterAdvice<T extends AdviceItem>(items: readonly T[], f: AdviceFilters): T[] {
  return items.filter(
    (r) =>
      (!f.workspaceId || r.workspaceId === f.workspaceId) &&
      (!f.priority || r.priorityLevel === f.priority) &&
      (!f.effort || r.effort === f.effort) &&
      (!f.status || r.status === f.status),
  );
}

export const hasFilters = (f: AuditFilters | AdviceFilters): boolean => Object.values(f).some((v) => v !== '');
