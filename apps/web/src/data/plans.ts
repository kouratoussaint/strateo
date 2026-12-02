import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyDataError } from './profiles';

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

export interface PlanRepository {
  /** Création atomique et idempotente (fonction SQL create_action_plan, ADR-0023). */
  create(plan: NewPlan): Promise<string>;
  /** Plan créé à partir d'un audit (le plus récent), ou null. */
  forAudit(auditId: string): Promise<ActionPlan | null>;
  setTaskStatus(workspaceId: string, taskId: string, status: TaskStatus): Promise<void>;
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
      (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999') || (a.priorityLevel ? ORDER[a.priorityLevel] : 9) - (b.priorityLevel ? ORDER[b.priorityLevel] : 9),
  );

type Row = Record<string, unknown>;

export function createSupabasePlanRepository(client: SupabaseClient): PlanRepository {
  return {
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
        .select('id, workspace_id, audit_id, title, horizon_days, action_tasks(id, recommendation_id, title, description, status, priority_level, due_at, completed_at)')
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
          })),
        ),
      };
    },
    async setTaskStatus(workspaceId, taskId, status) {
      const { error } = await client.from('action_tasks').update({ status }).eq('id', taskId).eq('workspace_id', workspaceId);
      if (error) throw classifyDataError(error);
    },
  };
}

/** Délai par niveau de priorité dans un plan de 30 jours (jours après la création). */
export const DUE_DAYS: Readonly<Record<PriorityLevel, number>> = { very_high: 7, high: 14, medium: 21, low: 30 };
