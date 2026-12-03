import { Inbox, LoaderCircle, RefreshCw, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Button } from './button';
import { IllustratedIcon } from '../visual/illustrations';

/** Niveau du titre, à choisir selon la hiérarchie de la page (ordre des titres respecté). */
export type HeadingLevel = 'h1' | 'h2' | 'h3';

export type EmptyStateProps = {
  icon?: LucideIcon;
  /** Illustration à la place de l'icône mise en scène (ADR-0055). */
  illustration?: ReactNode;
  title: string;
  titleAs?: HeadingLevel;
  description?: string;
  action?: ReactNode;
  className?: string;
};

/** État vide : explique pourquoi c'est vide et quoi faire ensuite. Jamais de chiffres fictifs. */
export function EmptyState({ icon = Inbox, illustration, title, titleAs: Title = 'h3', description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-4 py-8 text-center', className)}>
      {illustration ?? <IllustratedIcon icon={icon} />}
      <Title className="text-h3 font-medium text-fg">{title}</Title>
      {description ? <p className="max-w-md text-secondary text-fg-muted">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export type ErrorStateProps = {
  title?: string;
  titleAs?: HeadingLevel;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
};

/** Erreur récupérable : message humain, action de reprise, aucun détail technique. */
export function ErrorState({
  title = 'Cette action n’a pas abouti',
  titleAs: Title = 'h3',
  description = 'Vos données sont intactes. Vérifiez votre connexion puis réessayez.',
  onRetry,
  retryLabel = 'Réessayer',
  className,
}: ErrorStateProps) {
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 px-4 py-10 text-center', className)}>
      <TriangleAlert aria-hidden className="size-8 text-danger-fg" />
      <Title className="text-h3 font-medium text-fg">{title}</Title>
      <p className="max-w-md text-secondary text-fg-muted">{description}</p>
      {onRetry ? (
        <Button variant="secondary" icon={<RefreshCw aria-hidden className="size-5" />} onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}

/** Chargement annoncé aux lecteurs d'écran ; le libellé décrit l'étape réelle. */
export function LoadingState({ label = 'Chargement…', className }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn('flex items-center justify-center gap-3 py-8', className)}>
      <LoaderCircle aria-hidden className="size-6 animate-spin text-primary-fg motion-reduce:animate-none" />
      <span className="text-secondary text-fg-muted">{label}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('animate-pulse rounded-button bg-border motion-reduce:animate-none', className)} />
  );
}
