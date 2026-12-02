import { Volume2 } from 'lucide-react';
import { useId } from 'react';
import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { usePreferences } from '../../settings/PreferencesContext';
import type { MotionPreference } from '../../settings/preferences';

const MOTION: { value: MotionPreference; label: string }[] = [
  { value: 'system', label: 'Selon l’appareil' },
  { value: 'reduce', label: 'Réduites' },
];

/** Réglages de confort : animations et sons (désactivés par défaut), mémorisés sur cet appareil. */
export function ComfortSettings() {
  const { preferences, update, preview } = usePreferences();
  const volumeId = useId();
  const percent = Math.round(preferences.volume * 100);
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-secondary text-fg-muted">Animations</legend>
        <div className="flex flex-wrap gap-2">
          {MOTION.map(({ value, label }) => {
            const active = preferences.motion === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => update({ motion: value })}
                className={cn(
                  'inline-flex h-(--st-size-touch-min) items-center rounded-button border px-4 font-medium',
                  active ? 'border-primary bg-primary text-on-primary' : 'border-input bg-surface text-fg',
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
        <p className="text-secondary text-fg-muted">Le réglage « réduire les animations » de l’appareil est toujours respecté.</p>
      </fieldset>

      <div className="flex flex-col gap-3">
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-(--st-primary)"
            checked={preferences.sounds}
            onChange={(e) => update({ sounds: e.target.checked })}
          />
          <span className="text-fg">Sons (fin d’audit, rapport prêt, confirmations, notifications, perte du réseau)</span>
        </label>
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-(--st-primary)"
            checked={preferences.tapSounds}
            disabled={!preferences.sounds}
            onChange={(e) => update({ tapSounds: e.target.checked })}
          />
          <span className="text-fg">Son à chaque appui sur un bouton</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor={volumeId} className="text-fg">
            Volume
          </label>
          <input
            id={volumeId}
            type="range"
            min={0}
            max={100}
            step={10}
            value={percent}
            aria-valuetext={`${percent} %`}
            disabled={!preferences.sounds}
            onChange={(e) => update({ volume: Number(e.target.value) / 100 })}
            className="w-48 accent-(--st-primary)"
          />
          <span className="text-secondary text-fg-muted">{percent} %</span>
          <Button variant="secondary" size="sm" icon={<Volume2 aria-hidden className="size-5" />} disabled={!preferences.sounds} onClick={() => preview('success')}>
            Essayer
          </Button>
        </div>
      </div>
    </div>
  );
}
