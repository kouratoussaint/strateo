import { ListChecks } from 'lucide-react';
import { useState } from 'react';
import { PLAN_TITLE, planFromRecommendations } from '../../audit/plan';
import { PRIORITY_LABELS, PRIORITY_TONES } from '../../audit/labels';
import { Alert, Badge, Button, Card, LoadingState, SelectField } from '../../components/ui';
import type { AuditDetail } from '../../data/audits';
import { dataErrorMessage } from '../../data/messages';
import { planProgress, type TaskStatus } from '../../data/plans';
import { useCreatePlan, usePlanForAudit, useSetTaskStatus } from '../../data/usePlans';
import { useSound } from '../../settings/PreferencesContext';

const STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  todo: 'À faire',
  in_progress: 'En cours',
  done: 'Terminée',
  cancelled: 'Abandonnée',
};

const dueFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });

function CreatePlan({ audit }: { audit: AuditDetail }) {
  const create = useCreatePlan(audit.id);
  const sound = useSound();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(audit.recommendations.map((r) => r.id)));
  // Identifiants fixés avant le premier envoi : une nouvelle tentative ne crée pas de doublon.
  const [planId] = useState(() => crypto.randomUUID());
  const [taskIds] = useState(() => new Map(audit.recommendations.map((r) => [r.id, crypto.randomUUID()])));
  const [nowMs] = useState(() => Date.now());
  if (audit.recommendations.length === 0) {
    return <p className="text-fg-muted">Aucune recommandation à transformer en tâches pour cet audit.</p>;
  }
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <div className="flex flex-col gap-4">
      <p className="text-fg-muted">Choisissez les recommandations à suivre. Chacune devient une tâche avec une échéance selon sa priorité.</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Recommandations retenues</legend>
        {audit.recommendations.map((r) => (
          <label key={r.id} className="flex items-start gap-3 rounded-button border border-border p-3">
            <input type="checkbox" className="mt-1 size-5 shrink-0 accent-(--st-primary)" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
            <span className="flex flex-col gap-1">
              <span className="font-medium text-fg">{r.observation}</span>
              {r.priorityLevel ? <span className="text-secondary text-fg-muted">{PRIORITY_LABELS[r.priorityLevel]}</span> : null}
            </span>
          </label>
        ))}
      </fieldset>
      {create.isError ? (
        <Alert tone="danger" title="Création impossible">
          {dataErrorMessage(create.error)} Vous pouvez réessayer sans risque de doublon.
        </Alert>
      ) : null}
      <div>
        <Button
          icon={<ListChecks aria-hidden className="size-5" />}
          loading={create.isPending}
          disabled={selected.size === 0}
          onClick={() =>
            create.mutate(
              planFromRecommendations({
                planId,
                workspaceId: audit.workspaceId,
                auditId: audit.id,
                recommendations: audit.recommendations,
                selected,
                nowMs,
                newId: (() => {
                  const ordered = audit.recommendations.filter((r) => selected.has(r.id)).map((r) => taskIds.get(r.id) ?? crypto.randomUUID());
                  let i = 0;
                  return () => ordered[i++] ?? crypto.randomUUID();
                })(),
              }),
              { onSuccess: () => sound('success') },
            )
          }
        >
          Créer le plan ({selected.size} tâche{selected.size > 1 ? 's' : ''})
        </Button>
      </div>
    </div>
  );
}

/** Plan d'action d'un audit : création à partir des recommandations, puis suivi des tâches. */
export function PlanSection({ audit, editable }: { audit: AuditDetail; editable: boolean }) {
  const plan = usePlanForAudit(audit.id);
  const setStatus = useSetTaskStatus(audit.id, audit.workspaceId);
  const sound = useSound();
  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-h3 font-semibold text-fg">Plan d’action</h2>
      {plan.isPending ? <LoadingState label="Chargement du plan…" /> : null}
      {plan.isLoadingError ? (
        <Alert tone="danger" title="Plan indisponible">
          {dataErrorMessage(plan.error)}
        </Alert>
      ) : null}
      {plan.data === null ? (
        editable ? (
          <CreatePlan audit={audit} />
        ) : (
          <p className="text-fg-muted">Aucun plan d’action pour cet audit.</p>
        )
      ) : null}
      {plan.data ? (
        <>
          {(() => {
            const { done, total } = planProgress(plan.data.tasks);
            return (
              <div className="flex flex-col gap-2">
                <p className="font-medium text-fg">
                  {plan.data.title || PLAN_TITLE} : {done} tâche{done > 1 ? 's' : ''} terminée{done > 1 ? 's' : ''} sur {total}
                </p>
                <progress className="h-2 w-full accent-(--st-primary)" max={Math.max(total, 1)} value={done} aria-label="Avancement du plan">
                  {done} sur {total}
                </progress>
              </div>
            );
          })()}
          {setStatus.isError ? (
            <Alert tone="danger" title="Modification impossible">
              {dataErrorMessage(setStatus.error)}
            </Alert>
          ) : null}
          <ol className="flex flex-col gap-3">
            {plan.data.tasks.map((t) => (
              <li key={t.id} className="flex flex-col gap-2 rounded-button border border-border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  {t.priorityLevel ? <Badge tone={PRIORITY_TONES[t.priorityLevel]}>{PRIORITY_LABELS[t.priorityLevel]}</Badge> : null}
                  <span className={t.status === 'done' ? 'font-semibold text-fg line-through' : 'font-semibold text-fg'}>{t.title}</span>
                </div>
                {t.description ? <p className="whitespace-pre-line text-fg">{t.description}</p> : null}
                {t.dueAt ? <p className="text-secondary text-fg-muted">Échéance : {dueFmt.format(new Date(t.dueAt))}</p> : null}
                {editable ? (
                  <div className="max-w-60">
                    <SelectField
                      label={`État de la tâche « ${t.title.slice(0, 40)} »`}
                      value={t.status}
                      onChange={(e) => {
                        const status = e.target.value as TaskStatus;
                        setStatus.mutate({ taskId: t.id, status }, { onSuccess: () => (status === 'done' ? sound('success') : undefined) });
                      }}
                      options={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
                    />
                  </div>
                ) : (
                  <Badge>{STATUS_LABELS[t.status]}</Badge>
                )}
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Card>
  );
}
