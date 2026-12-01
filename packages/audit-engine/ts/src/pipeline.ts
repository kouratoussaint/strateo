import type { AuditStatus } from './types.ts';

/** Étapes réelles du pipeline (docs/specifications/02-architecture.md), dans l'ordre. */
export const PIPELINE_STAGES = ['queued', 'validating', 'preprocessing', 'analyzing', 'scoring', 'generating'] as const;
export const TERMINAL_STATUSES: readonly AuditStatus[] = ['completed', 'partial', 'failed', 'cancelled'];

/** Transitions autorisées : identiques à private.audit_transition_allowed (migration 20261201180400). */
const TRANSITIONS: Readonly<Record<AuditStatus, readonly AuditStatus[]>> = {
  draft: ['queued', 'cancelled'],
  queued: ['validating', 'cancelled', 'failed'],
  validating: ['preprocessing', 'draft', 'failed', 'cancelled'],
  preprocessing: ['analyzing', 'failed', 'cancelled'],
  analyzing: ['scoring', 'failed', 'cancelled'],
  scoring: ['generating', 'failed', 'cancelled'],
  generating: ['completed', 'partial', 'failed', 'cancelled'],
  completed: [],
  partial: [],
  failed: ['queued'],
  cancelled: [],
};

export const AUDIT_STATUSES = Object.keys(TRANSITIONS) as AuditStatus[];

export function canTransition(from: AuditStatus, to: AuditStatus): boolean {
  return from === to || TRANSITIONS[from].includes(to);
}

export function isTerminal(status: AuditStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

/** Étape suivante du parcours nominal, ou null (état terminal, brouillon à mettre en file, échec à relancer). */
export function nextStage(status: AuditStatus): AuditStatus | null {
  const i = (PIPELINE_STAGES as readonly string[]).indexOf(status);
  if (i === -1 || i === PIPELINE_STAGES.length - 1) return null;
  return PIPELINE_STAGES[i + 1]!;
}

/**
 * Progression réelle (étapes franchies ÷ étapes du pipeline), jamais simulée :
 * brouillon 0, en file 0, terminé 1 ; échec et annulation : null (pas de progression à afficher).
 */
export function progress(status: AuditStatus): number | null {
  if (status === 'completed' || status === 'partial') return 1;
  if (status === 'failed' || status === 'cancelled') return null;
  if (status === 'draft') return 0;
  return (PIPELINE_STAGES as readonly string[]).indexOf(status) / PIPELINE_STAGES.length;
}
