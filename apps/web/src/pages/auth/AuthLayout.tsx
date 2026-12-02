import type { ReactNode } from 'react';
import { Card } from '../../components/ui';

/** Gabarit des écrans d'accès : symbole validé, titre, formulaire et liens secondaires. */
export function AuthLayout({ title, intro, children, footer }: { title: string; intro?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main id="contenu" tabIndex={-1} className="grid min-h-screen grid-cols-1 place-items-center p-(--st-screen-margin) py-10">
      <div className="motion-enter flex w-full max-w-md flex-col gap-6">
        <div className="flex items-center gap-3">
          <img src="/brand/symbole.svg" alt="" width={36} height={42} className="h-10 w-auto" />
          <span className="text-h3 font-semibold text-fg">Stratéo</span>
        </div>
        <Card className="flex flex-col gap-5 p-6">
          <div className="flex flex-col gap-2">
            <h1 className="text-h2 font-semibold text-fg">{title}</h1>
            {intro ? <div className="text-fg-muted">{intro}</div> : null}
          </div>
          {children}
        </Card>
        {footer ? <nav aria-label="Autres actions" className="flex flex-col items-center gap-2 text-secondary">{footer}</nav> : null}
      </div>
    </main>
  );
}

export const linkClass = 'font-medium text-primary-fg underline underline-offset-4';
