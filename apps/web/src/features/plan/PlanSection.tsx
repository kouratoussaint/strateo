import { ListChecks } from 'lucide-react';
import { useState } from 'react';
import { PLAN_TITLE, planFromRecommendations } from '../../audit/plan';
import { PRIORITY_LABELS, PRIORITY_TONES } from '../../audit/labels';
import { Alert, Badge, Button, Card, LoadingState, SelectField } from '../../components/ui';
import type { AuditDetail } from '../../data/audits';
import { dataErrorMessage } from '../../data/messages';
import { planFromNew, planProgress, type TaskStatus } from '../../data/plans';
import { ProgressBar } from '../../components/ui/progress-bar';
import { DataError } from '../../data/profiles';
import { TASK_STATUS_LABELS as STATUS_LABELS, useCreatePlan, usePlanForAudit, useSetTaskStatus } from '../../data/usePlans';
import type { OutboxEntry } from '../../offline/outbox';
import { usePlanOutboxActions } from '../../offline/usePlanOutbox';
import { useOutbox } from '../../offline/useOutbox';
import { useSound } from '../../settings/PreferencesContext';

type PlanEntry = Extract<OutboxEntry, { kind: 'plan.create' }>;
type TaskEntry = Extract<OutboxEntry, { kind: 'task.status' }>;

const refusal = (entry: OutboxEntry) => dataErrorMessage(new DataError((entry.error ?? 'unknown') as DataError['kind']));

const dueFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });

function CreatePlan({ audit }: { audit: AuditDetail }) {
  const create = useCreatePlan(audit.id);
  const sound = useSound();
  // Pré-cochées : les priorités hautes et très hautes seulement (ADR-0054) ; le reste se choisit.
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(audit.recommendations.filter((r) => r.priorityLevel === 'very_high' || r.priorityLevel === 'high').map((r) => r.id)),
  );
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
      <p className="text-fg-muted">
        Choisissez les recommandations à suivre (les priorités hautes sont pré-cochées). Chacune devient une tâche avec une échéance selon sa priorité.
      </p>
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

/** Plan d'action d'un audit : création à partir des recommandations, puis suivi des tâches (hors connexion compris). */
export function PlanSection({ audit, editable }: { audit: AuditDetail; editable: boolean }) {
  const plan = usePlanForAudit(audit.id);
  const outbox = useOutbox();
  const setStatus = useSetTaskStatus(audit.id, audit.workspaceId);
  const actions = usePlanOutboxActions(audit.id);
  const sound = useSound();

  const entries = (outbox.data ?? []).filter((e) => e.workspaceId === audit.workspaceId);
  const planEntry = entries.find((e): e is PlanEntry => e.kind === 'plan.create' && e.payload.auditId === audit.id);
  const taskEntries = new Map(
    entries.filter((e): e is TaskEntry => e.kind === 'task.status' && e.payload.auditId === audit.id).map((e) => [e.payload.taskId, e]),
  );
  const serverPlan = plan.data ?? null;
  const planPending = serverPlan === null && planEntry !== undefined;
  const shown = serverPlan ?? (planEntry ? planFromNew(planEntry.payload) : null);
  // État affiché : changement en cours d'envoi, sinon changement en attente sur l'appareil, sinon état du serveur.
  const statusOf = (taskId: string, server: TaskStatus): TaskStatus => {
    const sending = setStatus.isPending && setStatus.variables?.task.id === taskId ? setStatus.variables.status : undefined;
    return sending ?? taskEntries.get(taskId)?.payload.status ?? server;
  };
  const conflict = setStatus.error instanceof DataError && setStatus.error.kind === 'conflict';

  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-h3 font-semibold text-fg">Plan d’action</h2>
      {plan.isPending && !planEntry ? <LoadingState label="Chargement du plan…" /> : null}
      {plan.isLoadingError && !planEntry ? (
        <Alert tone="danger" title="Plan indisponible">
          {dataErrorMessage(plan.error)}
        </Alert>
      ) : null}
      {plan.data === null && !planEntry ? (
        editable ? (
          <CreatePlan audit={audit} />
        ) : (
          <p className="text-fg-muted">Aucun plan d’action pour cet audit.</p>
        )
      ) : null}
      {planPending && planEntry ? (
        planEntry.status === 'failed' ? (
          <Alert
            tone="danger"
            title="Envoi du plan refusé"
            action={
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => void actions.retry(planEntry)}>
                  Réessayer
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void actions.abandonPlan(planEntry)}>
                  Abandonner ce plan
                </Button>
              </div>
            }
          >
            {refusal(planEntry)}
          </Alert>
        ) : (
          <Alert tone="info" title="Plan enregistré sur cet appareil">
            Il sera envoyé dès le retour du réseau, avec les changements d’état de ses tâches.
          </Alert>
        )
      ) : null}
      {shown ? (
        <>
          {(() => {
            const { done, total } = planProgress(shown.tasks.map((t) => ({ ...t, status: statusOf(t.id, t.status) })));
            return (
              <div className="flex flex-col gap-2">
                <p className="font-medium text-fg">
                  {shown.title || PLAN_TITLE} : {done} tâche{done > 1 ? 's' : ''} terminée{done > 1 ? 's' : ''} sur {total}
                </p>
                <ProgressBar label="Avancement du plan" value={done} max={total} valueText={`${done} sur ${total}`} />
              </div>
            );
          })()}
          {setStatus.isError ? (
            <Alert tone={conflict ? 'warning' : 'danger'} title={conflict ? 'Tâche modifiée entre-temps' : 'Modification impossible'}>
              {dataErrorMessage(setStatus.error)}
              {conflict ? ' Choisissez à nouveau son état si nécessaire.' : ''}
            </Alert>
          ) : null}
          <ol className="flex flex-col gap-3">
            {shown.tasks.map((t) => {
              const status = statusOf(t.id, t.status);
              const change = taskEntries.get(t.id);
              return (
                <li key={t.id} className="flex flex-col gap-2 rounded-button border border-border p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {t.priorityLevel ? <Badge tone={PRIORITY_TONES[t.priorityLevel]}>{PRIORITY_LABELS[t.priorityLevel]}</Badge> : null}
                    <span className={status === 'done' ? 'font-semibold text-fg line-through' : 'font-semibold text-fg'}>{t.title}</span>
                    {change?.status === 'pending' ? <Badge tone="warning">En attente d’envoi</Badge> : null}
                  </div>
                  {t.description ? <p className="whitespace-pre-line text-fg">{t.description}</p> : null}
                  {t.dueAt ? <p className="text-secondary text-fg-muted">Échéance : {dueFmt.format(new Date(t.dueAt))}</p> : null}
                  {change?.status === 'failed' ? (
                    change.error === 'conflict' ? (
                      <Alert
                        tone="warning"
                        title="Modifiée ailleurs entre-temps"
                        action={
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="secondary" onClick={() => void actions.applyMine(change)}>
                              Appliquer mon choix
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => void actions.discard(change)}>
                              Garder l’état actuel
                            </Button>
                          </div>
                        }
                      >
                        État actuel : {STATUS_LABELS[t.status]}. Votre choix fait sur cet appareil : {STATUS_LABELS[change.payload.status]}.
                      </Alert>
                    ) : (
                      <Alert
                        tone="danger"
                        title="Modification refusée"
                        action={
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="secondary" onClick={() => void actions.retry(change)}>
                              Réessayer
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => void actions.discard(change)}>
                              Abandonner ce changement
                            </Button>
                          </div>
                        }
                      >
                        {refusal(change)}
                      </Alert>
                    )
                  ) : null}
                  {editable ? (
                    <div className="max-w-60">
                      <SelectField
                        label={`État de la tâche « ${t.title.slice(0, 40)} »`}
                        value={status}
                        onChange={(e) => {
                          const next = e.target.value as TaskStatus;
                          setStatus.mutate(
                            { plan: shown, task: t, status: next, planPending },
                            { onSuccess: () => (next === 'done' ? sound('success') : undefined) },
                          );
                        }}
                        options={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
                      />
                    </div>
                  ) : (
                    <Badge>{STATUS_LABELS[status]}</Badge>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      ) : null}
    </Card>
  );
}
