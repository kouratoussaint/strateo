import type { LucideIcon } from 'lucide-react';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface TabDef<T extends string> {
  readonly id: T;
  readonly label: string;
  readonly icon: LucideIcon;
}

const tabId = (prefix: string, id: string) => `${prefix}-onglet-${id}`;
const panelId = (prefix: string, id: string) => `${prefix}-panneau-${id}`;

/**
 * Onglets accessibles (motif WAI-ARIA « tabs », activation automatique) :
 * flèches gauche/droite, Début et Fin déplacent le focus et la sélection.
 */
export function Tabs<T extends string>({
  tabs,
  selected,
  onSelect,
  prefix,
  label,
}: {
  tabs: readonly TabDef<T>[];
  selected: T;
  onSelect: (id: T) => void;
  prefix: string;
  label: string;
}) {
  const refs = useRef(new Map<T, HTMLButtonElement>());

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((t) => t.id === selected);
    const moves: Readonly<Record<string, number>> = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = moves[event.key];
    const target = next === undefined ? undefined : tabs[next];
    if (target === undefined) return;
    event.preventDefault();
    onSelect(target.id);
    refs.current.get(target.id)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="flex gap-1 overflow-x-auto border-b border-border"
    >
      {tabs.map(({ id, label: tabLabel, icon: Icon }) => {
        const active = id === selected;
        return (
          <button
            key={id}
            ref={(node) => {
              if (node) refs.current.set(id, node);
              else refs.current.delete(id);
            }}
            type="button"
            role="tab"
            id={tabId(prefix, id)}
            aria-selected={active}
            aria-controls={panelId(prefix, id)}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(id)}
            className={cn(
              'inline-flex h-(--st-size-touch-min) shrink-0 items-center gap-2 border-b-2 px-4 font-medium',
              active ? 'border-primary text-primary-fg' : 'border-transparent text-fg-muted hover:text-fg',
            )}
          >
            <Icon aria-hidden className="size-5" />
            {tabLabel}
          </button>
        );
      })}
    </div>
  );
}

/** Panneau toujours monté (les saisies sont conservées en changeant d'onglet), masqué s'il n'est pas actif. */
export function TabPanel({
  prefix,
  id,
  selected,
  title,
  description,
  children,
}: {
  prefix: string;
  id: string;
  selected: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={panelId(prefix, id)}
      aria-labelledby={tabId(prefix, id)}
      hidden={id !== selected}
      tabIndex={0}
      className="flex flex-col gap-6 pt-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-h2 font-semibold text-fg">{title}</h2>
        <p className="text-secondary text-fg-muted">{description}</p>
      </div>
      {children}
    </div>
  );
}
