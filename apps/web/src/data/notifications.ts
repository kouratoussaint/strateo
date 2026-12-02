import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyDataError } from './profiles';

/** Types créés par le serveur (ADR-0037). */
export type NotificationType = 'task_due' | 'sync_completed' | 'audit_completed' | 'report_ready' | 'quota_reached';

export type AppNotification = {
  readonly id: string;
  readonly type: NotificationType;
  readonly title: string;
  readonly body: string | null;
  /** Espace concerné, s'il existe encore (lien vers sa fiche). */
  readonly workspaceId: string | null;
  readonly readAt: string | null;
  readonly createdAt: string;
};

/** Notifications affichées au plus (les plus récentes). */
export const NOTIFICATIONS_LIMIT = 100;

export interface NotificationRepository {
  /** Crée les rappels des tâches à échéance (serveur, sans doublon) et renvoie le nombre de non lues. */
  refresh(): Promise<number>;
  list(): Promise<readonly AppNotification[]>;
  markRead(ids: readonly string[]): Promise<void>;
  /** Retire une notification : masquée, jamais recréée pour le même événement. */
  dismiss(id: string): Promise<void>;
  /** Avis « audit enregistré après reconnexion » pour les audits envoyés par la file d'attente. */
  recordSyncedAudits(auditIds: readonly string[]): Promise<void>;
}

type Row = Record<string, unknown>;

export function createSupabaseNotificationRepository(client: SupabaseClient): NotificationRepository {
  return {
    async refresh() {
      const { data, error } = await client.rpc('refresh_notifications');
      if (error || typeof data !== 'number') throw classifyDataError(error);
      return data;
    },
    async list() {
      const { data, error } = await client
        .from('notifications')
        .select('id, type, title, body, workspace_id, read_at, created_at')
        .is('dismissed_at', null)
        .order('created_at', { ascending: false })
        .limit(NOTIFICATIONS_LIMIT);
      if (error) throw classifyDataError(error);
      return ((data ?? []) as Row[]).map((r) => ({
        id: r.id as string,
        type: r.type as NotificationType,
        title: r.title as string,
        body: (r.body as string | null) ?? null,
        workspaceId: (r.workspace_id as string | null) ?? null,
        readAt: (r.read_at as string | null) ?? null,
        createdAt: r.created_at as string,
      }));
    },
    async markRead(ids) {
      if (ids.length === 0) return;
      const { error } = await client.from('notifications').update({ read_at: new Date().toISOString() }).in('id', [...ids]).is('read_at', null);
      if (error) throw classifyDataError(error);
    },
    async dismiss(id) {
      const { error } = await client.from('notifications').update({ dismissed_at: new Date().toISOString() }).eq('id', id);
      if (error) throw classifyDataError(error);
    },
    async recordSyncedAudits(auditIds) {
      if (auditIds.length === 0) return;
      const { error } = await client.rpc('record_synced_audits', { p_audits: [...auditIds] });
      if (error) throw classifyDataError(error);
    },
  };
}
