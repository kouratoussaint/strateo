/**
 * Barre de progression accessible (rôle progressbar, valeur annoncée en texte) : elle se remplit en 500 ms (token
 * « chart », ADR-0051), puis suit chaque changement ; immédiate si le mouvement est réduit.
 */
export function ProgressBar({ label, value, max, valueText }: { label: string; value: number; max: number; valueText: string }) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(max, 1)}
      aria-valuenow={value}
      aria-valuetext={valueText}
      className="h-2 w-full overflow-hidden rounded-full bg-border"
    >
      <div
        data-testid="progress-fill"
        className="h-full origin-left rounded-full bg-primary transition-transform duration-(--st-motion-chart) ease-out animate-[st-grow_var(--st-motion-chart)_ease-out]"
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  );
}
