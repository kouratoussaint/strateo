import type { SaveAuditPayload } from '../audit/payload';
import type { NewPlan, TaskStatus } from '../data/plans';

/** Changement d'état d'une tâche, appliqué seulement si la tâche est encore à la version lue (ADR-0032). */
export type TaskStatusChange = {
  readonly planId: string;
  readonly auditId: string | null;
  readonly taskId: string;
  readonly status: TaskStatus;
  readonly expectedVersion: number;
};

type EntryBase = {
  /** Identifiant de l'objet concerné (UUID fixé par l'appareil) : une seule opération en attente par objet. */
  readonly id: string;
  readonly userId: string;
  readonly workspaceId: string;
  /** Description pour l'utilisateur (« Audit complet · Instagram · 1–30 nov. 2026 »). */
  readonly label: string;
  readonly createdAt: string;
  readonly attempts: number;
  readonly status: 'pending' | 'failed';
  /** Motif d'échec définitif (droits, données refusées, conflit) : l'utilisateur décide de réessayer ou d'abandonner. */
  readonly error: string | null;
};

/**
 * Opération mise en attente faute de réseau (ADR-0029, ADR-0032), envoyée par les mêmes appels qu'en ligne :
 * enregistrement d'un audit et création d'un plan (idempotents par UUID), changement d'état d'une tâche (conditionné
 * par sa version : un conflit est signalé, jamais écrasé en silence).
 */
export type OutboxEntry = EntryBase &
  (
    | { readonly kind: 'audit.save'; readonly payload: SaveAuditPayload }
    | { readonly kind: 'plan.create'; readonly payload: NewPlan }
    | { readonly kind: 'task.status'; readonly payload: TaskStatusChange }
  );

export interface OutboxStore {
  list(userId: string): Promise<OutboxEntry[]>;
  put(entry: OutboxEntry): Promise<void>;
  remove(id: string): Promise<void>;
  /** Changement de contenu (pour rafraîchir l'affichage) ; renvoie la fonction de désabonnement. */
  subscribe(listener: () => void): () => void;
}

const byDate = (a: OutboxEntry, b: OutboxEntry) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/** Stockage en mémoire (tests, navigateur sans IndexedDB). */
export class MemoryOutboxStore implements OutboxStore {
  readonly entries = new Map<string, OutboxEntry>();
  private readonly listeners = new Set<() => void>();

  async list(userId: string) {
    return [...this.entries.values()].filter((e) => e.userId === userId).sort(byDate);
  }

  async put(entry: OutboxEntry) {
    this.entries.set(entry.id, entry);
    this.emit();
  }

  async remove(id: string) {
    this.entries.delete(id);
    this.emit();
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private emit() {
    for (const l of this.listeners) l();
  }
}

/**
 * File d'attente persistante sur l'appareil (IndexedDB via Dexie), propre à chaque compte. Dexie est chargé à la
 * première utilisation pour ne pas alourdir le démarrage.
 */
export class DexieOutboxStore implements OutboxStore {
  private readonly db = import('./outbox-db').then((m) => m.openOutboxDatabase());
  private readonly listeners = new Set<() => void>();

  async list(userId: string) {
    return (await (await this.db).outbox.where('userId').equals(userId).toArray()).sort(byDate);
  }

  async put(entry: OutboxEntry) {
    await (await this.db).outbox.put(entry);
    this.emit();
  }

  async remove(id: string) {
    await (await this.db).outbox.delete(id);
    this.emit();
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private emit() {
    for (const l of this.listeners) l();
  }
}

/** IndexedDB si disponible, sinon mémoire (la file vaut alors pour la session). */
export function createOutboxStore(): OutboxStore {
  return typeof indexedDB === 'undefined' ? new MemoryOutboxStore() : new DexieOutboxStore();
}
