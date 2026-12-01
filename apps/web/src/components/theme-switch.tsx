import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import type { ThemePreference } from '../theme/theme';
import { cn } from '../lib/cn';

const OPTIONS: { value: ThemePreference; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Clair', icon: Sun },
  { value: 'dark', label: 'Sombre', icon: Moon },
  { value: 'system', label: 'Système', icon: Monitor },
];

export function ThemeSwitch({ value, onChange }: { value: ThemePreference; onChange: (v: ThemePreference) => void }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-secondary text-fg-muted">Thème d’affichage</legend>
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map(({ value: v, label, icon: Icon }) => {
          const active = value === v;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(v)}
              className={cn(
                'inline-flex h-(--st-size-touch-min) items-center gap-2 rounded-button border px-4 font-medium',
                'transition-transform duration-(--st-motion-tap) ease-out active:scale-(--st-tap-scale) motion-reduce:transition-none',
                active ? 'border-primary bg-primary text-on-primary' : 'border-input bg-surface text-fg',
              )}
            >
              <Icon aria-hidden className="size-5" />
              {label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
