import { Check, X } from 'lucide-react';
import { passwordRules } from '../../auth/password';
import { cn } from '../../lib/cn';

/** Règles du mot de passe, mises à jour pendant la saisie (le symbole et le texte portent l'information). */
export function PasswordChecklist({ id, password }: { id: string; password: string }) {
  return (
    <ul id={id} className="flex flex-col gap-1 text-secondary" aria-label="Règles du mot de passe">
      {passwordRules(password).map((rule) => (
        <li key={rule.id} className={cn('flex items-center gap-2', rule.ok ? 'text-success-fg' : 'text-fg-muted')}>
          {rule.ok ? <Check aria-hidden className="size-4" /> : <X aria-hidden className="size-4" />}
          <span>
            {rule.label}
            <span className="sr-only">{rule.ok ? ' : respectée' : ' : non respectée'}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
