import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Badge } from './ui';

export interface StatItem {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: string;
}

/** Grille de mesures : libellé, valeur, précision éventuelle (définition, raison d'un N/D). */
export function StatGrid({ items, className }: { items: readonly StatItem[]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3', className)}>
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-1 rounded-button border border-border p-3">
          <dt className="text-secondary text-fg-muted">{item.label}</dt>
          <dd className="text-h3 font-semibold text-fg">{item.value}</dd>
          {item.hint ? <dd className="text-secondary text-fg-muted">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/** Liste de valeurs repérées (hashtags, liens…) ; « aucun » si vide. */
export function TokenList({ label, items }: { label: string; items: readonly string[] }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-secondary font-medium text-fg">
        {label} <span className="text-fg-muted">({items.length})</span>
      </p>
      {items.length === 0 ? (
        <p className="text-secondary text-fg-muted">Aucun élément repéré.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {items.map((item, i) => (
            <li key={`${item}-${i}`}>
              <Badge className="font-medium break-all">{item}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

