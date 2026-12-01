import { useId, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Badge, Card, CardTitle } from '../../components/ui';
import { cn } from '../../lib/cn';
import { formatWithUnit } from '../../lab/format';
import type { DerivedFact } from '../../lab/facts';
import { FACT_CATALOG } from '@strateo/recommendation-engine';

const FIELD = 'rounded-button border bg-surface px-4 text-body text-fg placeholder:text-fg-muted';

export type TextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
  label: string;
  help?: string;
  error?: string | null;
};

export function TextArea({ label, help, error, className, rows = 6, ...props }: TextAreaProps) {
  const id = useId();
  const helpId = help ? `${id}-aide` : undefined;
  const errorId = error ? `${id}-erreur` : undefined;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-secondary font-medium text-fg">
        {label}
      </label>
      <textarea
        id={id}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={[errorId, helpId].filter(Boolean).join(' ') || undefined}
        className={cn(FIELD, 'py-3 font-[inherit]', error ? 'border-danger-fg' : 'border-input', className)}
        {...props}
      />
      {error ? (
        <p id={errorId} className="text-secondary text-danger-fg">
          {error}
        </p>
      ) : null}
      {help ? (
        <p id={helpId} className="text-secondary text-fg-muted">
          {help}
        </p>
      ) : null}
    </div>
  );
}

export type SelectFieldProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'children'> & {
  label: string;
  /** Libellé lu par les lecteurs d'écran mais masqué (lignes de tableau). */
  hideLabel?: boolean;
  options: readonly { readonly value: string; readonly label: string }[];
  compact?: boolean;
};

export function SelectField({ label, hideLabel = false, options, compact = false, className, ...props }: SelectFieldProps) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-2', compact && 'gap-0')}>
      <label htmlFor={id} className={cn('text-secondary font-medium text-fg', hideLabel && 'sr-only')}>
        {label}
      </label>
      <select
        id={id}
        className={cn(FIELD, 'border-input', compact ? 'h-(--st-size-touch-min) px-3' : 'h-(--st-size-field)', className)}
        {...props}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Champ compact pour les lignes de formulaire (critères, faits). */
export function CompactInput({
  label,
  value,
  onChange,
  error,
  suffix,
  disabled,
  inputMode = 'decimal',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  suffix?: string;
  disabled?: boolean;
  inputMode?: 'decimal' | 'numeric' | 'text';
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <input
          id={id}
          value={value}
          disabled={disabled}
          inputMode={inputMode}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-erreur` : undefined}
          onChange={(e) => onChange(e.target.value)}
          placeholder="N/D"
          className={cn(
            FIELD,
            'h-(--st-size-touch-min) w-28 px-3 disabled:opacity-50',
            error ? 'border-danger-fg' : 'border-input',
          )}
        />
        {suffix ? <span className="text-secondary text-fg-muted">{suffix}</span> : null}
      </div>
      {error ? (
        <p id={`${id}-erreur`} className="text-secondary text-danger-fg">
          {error}
        </p>
      ) : null}
    </div>
  );
}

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

/** Rappelle quelles mesures seront proposées à l'onglet Recommandations (valeur exacte, arrondie à l'affichage). */
export function DerivedFactsNote({ facts }: { facts: readonly DerivedFact[] }) {
  if (facts.length === 0) return null;
  return (
    <Card className="flex flex-col gap-3">
      <CardTitle>Faits proposés aux recommandations</CardTitle>
      <p className="text-secondary text-fg-muted">
        Ces mesures correspondent exactement à des faits du catalogue. Vous pourrez les reprendre dans l’onglet
        Recommandations.
      </p>
      <ul className="flex flex-col gap-1">
        {facts.map((f) => {
          const def = FACT_CATALOG.get(f.key);
          return (
            <li key={f.key} className="text-secondary">
              <span className="text-fg">{def?.description ?? f.key}</span> :{' '}
              <span className="font-semibold">{formatWithUnit(f.value, def?.unit ?? 'none')}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-h2 font-semibold text-fg">{children}</h2>;
}
