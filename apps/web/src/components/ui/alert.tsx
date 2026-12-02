import { CircleCheck, CircleX, Info, TriangleAlert, WifiOff, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

type Tone = 'info' | 'success' | 'warning' | 'danger';

const ICONS: Record<Tone, LucideIcon> = { info: Info, success: CircleCheck, warning: TriangleAlert, danger: CircleX };
const ACCENTS: Record<Tone, string> = {
  info: 'text-info-fg',
  success: 'text-success-fg',
  warning: 'text-warning-fg',
  danger: 'text-danger-fg',
};

export type AlertProps = {
  tone?: Tone;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  className?: string;
};

/** Message contextuel. Les erreurs sont annoncées immédiatement (role="alert"), le reste poliment. */
export function Alert({ tone = 'info', title, children, action, icon, className }: AlertProps) {
  const Icon = icon ?? ICONS[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-card border border-border bg-surface p-4', tone === 'success' && 'motion-success', className)}
    >
      <Icon aria-hidden className={cn('mt-0.5 size-6 shrink-0', ACCENTS[tone])} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-semibold text-fg">{title}</p>
        {children ? <div className="text-secondary text-fg-muted">{children}</div> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    </div>
  );
}

/** Bandeau hors connexion (docs/specifications/05-ux-design.md : fonctionnement partiel hors ligne). */
export function OfflineBanner({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <Alert tone="warning" icon={WifiOff} title="Vous êtes hors connexion" className={className}>
      {children ?? 'Vos modifications sont enregistrées sur cet appareil et seront synchronisées dès le retour du réseau.'}
    </Alert>
  );
}
