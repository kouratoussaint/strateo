import Dexie, { type Table } from 'dexie';
import type { OutboxEntry } from './outbox';

class OutboxDatabase extends Dexie {
  outbox!: Table<OutboxEntry, string>;

  constructor() {
    super('strateo');
    this.version(1).stores({ outbox: 'id, userId, createdAt' });
  }
}

export const openOutboxDatabase = () => new OutboxDatabase();
