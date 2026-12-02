import { useId, type TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type TextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
  label: string;
  help?: string;
  error?: string | null;
};

/** Zone de texte sur plusieurs lignes, même gabarit que TextField. */
export function TextArea({ label, help, error, required, className, rows = 4, ...props }: TextAreaProps) {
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
      <textarea
        id={id}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={[errorId, helpId].filter(Boolean).join(' ') || undefined}
        className={cn(
          'rounded-button border bg-surface px-4 py-3 text-body text-fg placeholder:text-fg-muted',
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
