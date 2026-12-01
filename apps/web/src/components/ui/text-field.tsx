import { useId, type InputHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  label: string;
  /** Aide affichée sous le champ (format attendu, exemple). */
  help?: string;
  /** Message d'erreur : explique quoi corriger, jamais un code technique. */
  error?: string | null;
};

export function TextField({ label, help, error, required, className, 'aria-describedby': extraDescribedBy, ...props }: TextFieldProps) {
  const id = useId();
  const helpId = help ? `${id}-aide` : undefined;
  const errorId = error ? `${id}-erreur` : undefined;
  // Les descriptions supplémentaires (ex. règles du mot de passe) s'ajoutent à l'erreur et à l'aide.
  const describedBy = [errorId, helpId, extraDescribedBy].filter(Boolean).join(' ') || undefined;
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
      <input
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'h-(--st-size-field) rounded-button border bg-surface px-4 text-body text-fg placeholder:text-fg-muted',
          error ? 'border-danger-fg' : 'border-input',
          className,
        )}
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
