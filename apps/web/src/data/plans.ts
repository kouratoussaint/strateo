import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyDataError, DataError } from './profiles';

export type TaskStatus = 'todo' | 'in_progress' | 'done' | 'cancelled';
export type PriorityLevel = 'very_high' | 'high' | 'medium' | 'low';

export type ActionTask = {
  readonly id: string;
  readonly recommendationId: string | null;
  readonly title: string;
  readonly description: string | null;
  readonly status: TaskStatus;
  readonly priorityLevel: PriorityLevel | null;
  readonly dueAt: string | null;
  readonly completedAt: string | null;
  /** Version de la ligne (incrémentée par le serveur à chaque modification) : détection des conflits (ADR-0032). */
  readonly version: number;
};

export type ActionPlan = {
  readonly id: string;
  readonly workspaceId: string;
  readonly auditId: string | null;
  readonly title: string;
  readonly horizonDays: number;
  readonly tasks: readonly ActionTask[];
};

export type NewPlan = {
  readonly id: string;
  readonly workspaceId: string;
  readonly auditId: string | null;
  readonly title: string;
  readonly horizonDays: number;
  readonly tasks: readonly {
    readonly id: string;
    readonly recommendationId: string | null;
    readonly title: string;
    readonly description: string | null;
    readonly priorityLevel: PriorityLevel | null;
    readonly dueAt: string | null;
  }[];
};

/** Tâche ouverte d'un plan, avec son espace et l'audit du plan (accueil). */
export type OpenTask = {
  readonly id: string;
  readonly title: string;
  readonly status: 'todo' | 'in_progress';
  readonly priorityLevel: PriorityLevel | null;
  readonly dueAt: string | null;
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly auditId: string | null;
};

const dueDay = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' });

/**
 * Échéance d'une tâche pour l'accueil, comparée au jour (UTC) de `now` : « En retard » seulement à partir du
 * lendemain de l'échéance ; les échéances sont fixées à midi UTC (ADR-0023).
 */
export function dueLabel(dueAt: string | null, now: Date): string {
  if (!dueAt) return 'Sans échéance';
  const due = new Date(dueAt);
  const day = due.toISOString().slice(0, 10);
  const today = now.toISOString().slice(0, 10);
  if (day < today) return `En retard : échéance du ${dueDay.format(due)}`;
  if (day === today) return 'Échéance aujourd’hui';
  return `Échéance le ${dueDay.format(due)}`;
}

/** Tâches ouvertes lues pour l'accueil (les plus proches de leur échéance). */
export const OPEN_TASKS_MAX = 20;

export interface PlanRepository {
  /** Tâches à faire ou en cours des espaces actifs, échéance la plus proche d'abord, OPEN_TASKS_MAX au plus. */
  openTasks(): Promise<OpenTask[]>;
  /** Création atomique et idempotente (fonction SQL create_action_plan, ADR-0023). */
  create(plan: NewPlan): Promise<string>;
  /** Plan créé à partir d'un audit (le plus récent), ou null. */
  forAudit(auditId: string): Promise<ActionPlan | null>;
  /**
   * Nouvel état d'une tâche, seulement si elle est encore à la version lue (`expectedVersion`) ; sinon erreur
   * « conflict » (modifiée ailleurs entre-temps). Renvoie la nouvelle version.
   */
  setTaskStatus(workspaceId: string, taskId: string, status: TaskStatus, expectedVersion: number): Promise<number>;
}

/** Progression réelle : tâches terminées parmi les tâches non annulées (jamais de valeur inventée). */
export function planProgress(tasks: readonly ActionTask[]): { done: number; total: number } {
  const active = tasks.filter((t) => t.status !== 'cancelled');
  return { done: active.filter((t) => t.status === 'done').length, total: active.length };
}

const ORDER: Readonly<Record<PriorityLevel, number>> = { very_high: 0, high: 1, medium: 2, low: 3 };

/** Tri : échéance la plus proche d'abord, puis priorité. */
export const sortTasks = (tasks: readonly ActionTask[]): ActionTask[] =>
  [...tasks].sort(
    (a, b) =>
      (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999') ||
      (a.priorityLevel ? ORDER[a.priorityLevel] : 9) - (b.priorityLevel ? ORDER[b.priorityLevel] : 9),
  );

type Row = Record<string, unknown>;

export function createSupabasePlanRepository(client: SupabaseClient): PlanRepository {
  return {
    async openTasks() {
      const { data, error } = await client
        .from('action_tasks')
        .select('id, title, status, priority_level, due_at, workspace_id, action_plans(audit_id), workspaces(name, status)')
        .in('status', ['todo', 'in_progress'])
        .order('due_at', { ascending: true, nullsFirst: false })
        .limit(OPEN_TASKS_MAX);
      if (error || !data) throw classifyDataError(error);
      const one = (v: unknown): Row | null => (Array.isArray(v) ? ((v[0] as Row | undefined) ?? null) : ((v as Row | null) ?? null));
      return (data as Row[]).flatMap((t) => {
        const w = one(t.workspaces);
        if (!w || w.status === 'archived') return [];
        return [
          {
            id: t.id as string,
            title: t.title as string,
            status: t.status as OpenTask['status'],
            priorityLevel: (t.priority_level as PriorityLevel | null) ?? null,
            dueAt: (t.due_at as string | null) ?? null,
            workspaceId: t.workspace_id as string,
            workspaceName: w.name as string,
            auditId: (one(t.action_plans)?.audit_id as string | null | undefined) ?? null,
          },
        ];
      });
    },
    async create(plan) {
      const { data, error } = await client.rpc('create_action_plan', {
        p_plan: {
          id: plan.id,
          workspace_id: plan.workspaceId,
          audit_id: plan.auditId,
          title: plan.title,
          horizon_days: plan.horizonDays,
          tasks: plan.tasks.map((t) => ({
            id: t.id,
            recommendation_id: t.recommendationId,
            title: t.title,
            description: t.description,
            priority_level: t.priorityLevel,
            due_at: t.dueAt,
          })),
        },
      });
      if (error || typeof data !== 'string') throw classifyDataError(error);
      return data;
    },
    async forAudit(auditId) {
      const { data, error } = await client
        .from('action_plans')
        .select(
          'id, workspace_id, audit_id, title, horizon_days, action_tasks(id, recommendation_id, title, description, status, priority_level, due_at, completed_at, version)',
        )
        .eq('audit_id', auditId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw classifyDataError(error);
      if (!data) return null;
      const row = data as Row;
      return {
        id: row.id as string,
        workspaceId: row.workspace_id as string,
        auditId: (row.audit_id as string | null) ?? null,
        title: row.title as string,
        horizonDays: Number(row.horizon_days),
        tasks: sortTasks(
          ((row.action_tasks as Row[] | null) ?? []).map((t) => ({
            id: t.id as string,
            recommendationId: (t.recommendation_id as string | null) ?? null,
            title: t.title as string,
            description: (t.description as string | null) ?? null,
            status: t.status as TaskStatus,
            priorityLevel: (t.priority_level as PriorityLevel | null) ?? null,
            dueAt: (t.due_at as string | null) ?? null,
            completedAt: (t.completed_at as string | null) ?? null,
            version: Number(t.version),
          })),
        ),
      };
    },
    async setTaskStatus(workspaceId, taskId, status, expectedVersion) {
      const { data, error } = await client
        .from('action_tasks')
        .update({ status })
        .eq('id', taskId)
        .eq('workspace_id', workspaceId)
        .eq('version', expectedVersion)
        .select('version');
      if (error) throw classifyDataError(error);
      const row = (data as Row[] | null)?.[0];
      // Aucune ligne modifiée : la tâche a changé depuis sa lecture (ou n'est plus accessible).
      if (!row) throw new DataError('conflict');
      return Number(row.version);
    },
  };
}

/** Délai par niveau de priorité dans un plan de 30 jours (jours après la création). */
export const DUE_DAYS: Readonly<Record<PriorityLevel, number>> = { very_high: 7, high: 14, medium: 21, low: 30 };

/** Plan pas encore envoyé (file d'attente) : affiché comme un plan dont toutes les tâches sont à faire. */
export const planFromNew = (plan: NewPlan): ActionPlan => ({
  id: plan.id,
  workspaceId: plan.workspaceId,
  auditId: plan.auditId,
  title: plan.title,
  horizonDays: plan.horizonDays,
  tasks: sortTasks(plan.tasks.map((t) => ({ ...t, status: 'todo' as const, completedAt: null, version: 1 }))),
});
