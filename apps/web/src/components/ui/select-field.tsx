import { ChevronDown } from 'lucide-react';
import { useId, type SelectHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type SelectOption = { readonly value: string; readonly label: string };

export type SelectFieldProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'children'> & {
  label: string;
  options: readonly SelectOption[];
  help?: string;
  error?: string | null;
};

/** Liste déroulante native (accessible au clavier et aux lecteurs d'écran), même gabarit que TextField. */
export function SelectField({ label, options, help, error, required, className, ...props }: SelectFieldProps) {
  const id = useId();
  const helpId = help ? `${id}-aide` : undefined;
  const errorId = error ? `${id}-erreur` : undefined;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-secondary font-medium text-fg">
        {label}
        {required ? (
          <span className="text-danger-fg" aria-hidden>
            {' '}
            *
          </span>
        ) : null}
      </label>
      <div className="relative">
        <select
          id={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={[errorId, helpId].filter(Boolean).join(' ') || undefined}
          className={cn(
            'h-(--st-size-field) w-full appearance-none rounded-button border bg-surface pr-10 pl-4 text-body text-fg',
            error ? 'border-danger-fg' : 'border-input',
            className,
          )}
          {...props}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-fg-muted" />
      </div>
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
