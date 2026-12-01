import { Check, Circle, CircleX, LoaderCircle } from 'lucide-react';
import { cn } from '../../lib/cn';

/** Étapes réelles du pipeline d'audit (supabase/migrations : audits.status). */
export const AUDIT_STAGES = [
  { id: 'validating', label: 'Vérification des données' },
  { id: 'preprocessing', label: 'Préparation' },
  { id: 'analyzing', label: 'Analyse' },
  { id: 'scoring', label: 'Calcul du score' },
  { id: 'generating', label: 'Génération du rapport' },
] as const;

export type AuditStageId = (typeof AUDIT_STAGES)[number]['id'];
export type AuditStatus =
  | 'draft'
  | 'queued'
  | AuditStageId
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled';

type StepState = 'done' | 'current' | 'pending' | 'failed';

export function stageStates(status: AuditStatus, failedStage?: AuditStageId): StepState[] {
  const index = AUDIT_STAGES.findIndex((s) => s.id === status);
  return AUDIT_STAGES.map((_stage, i) => {
    if (status === 'completed' || status === 'partial') return 'done';
    if (status === 'failed') {
      const failedIndex = AUDIT_STAGES.findIndex((s) => s.id === failedStage);
      if (failedIndex < 0) return 'pending';
      return i < failedIndex ? 'done' : i === failedIndex ? 'failed' : 'pending';
    }
    if (index < 0) return 'pending';
    return i < index ? 'done' : i === index ? 'current' : 'pending';
  });
}

const STATUS_TEXT: Partial<Record<AuditStatus, string>> = {
  draft: 'Audit en préparation : ajoutez vos données puis lancez l’analyse.',
  queued: 'Audit en file d’attente.',
  completed: 'Audit terminé.',
  partial: 'Audit terminé avec des données partielles.',
  failed: 'L’audit s’est interrompu. Vos données sont conservées : vous pouvez le relancer.',
  cancelled: 'Audit annulé.',
};

/** Progression réelle uniquement : aucun pourcentage simulé. */
export function AuditProgress({
  status,
  failedStage,
  className,
}: {
  status: AuditStatus;
  failedStage?: AuditStageId;
  className?: string;
}) {
  const states = stageStates(status, failedStage);
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <ol className="flex flex-col gap-2">
        {AUDIT_STAGES.map((stage, i) => {
          const state = states[i] ?? 'pending';
          return (
            <li
              key={stage.id}
              aria-current={state === 'current' ? 'step' : undefined}
              className={cn('flex items-center gap-3', state === 'pending' ? 'text-fg-muted' : 'text-fg')}
            >
              {state === 'done' ? (
                <Check aria-hidden className="size-5 text-success-fg" />
              ) : state === 'current' ? (
                <LoaderCircle aria-hidden className="size-5 animate-spin text-primary-fg motion-reduce:animate-none" />
              ) : state === 'failed' ? (
                <CircleX aria-hidden className="size-5 text-danger-fg" />
              ) : (
                <Circle aria-hidden className="size-5" />
              )}
              <span className={state === 'current' ? 'font-semibold' : undefined}>{stage.label}</span>
              <span className="sr-only">
                {state === 'done' ? ' — terminé' : state === 'current' ? ' — en cours' : state === 'failed' ? ' — échec' : ' — à venir'}
              </span>
            </li>
          );
        })}
      </ol>
      {STATUS_TEXT[status] ? (
        <p role="status" className="text-secondary text-fg-muted">
          {STATUS_TEXT[status]}
        </p>
      ) : null}
    </div>
  );
}
