import { Card } from '../components/ui';
import { ThemeSwitch } from '../components/theme-switch';
import { LABORATOIRE_ENABLED, LABORATOIRE_ROUTE } from '../lab/enabled';
import type { ThemePreference } from '../theme/theme';

/**
 * Écran d'amorçage de la phase de construction. Aucune donnée, statistique ni
 * fonctionnalité n'est simulée : les modules arrivent selon PLAN.md.
 */
export function BootPage({ theme, onThemeChange }: { theme: ThemePreference; onThemeChange: (t: ThemePreference) => void }) {
  return (
    <main id="contenu" tabIndex={-1} className="grid min-h-screen place-items-center p-(--st-screen-margin)">
      <Card className="motion-enter flex w-full max-w-xl flex-col gap-4 p-6">
        <img
          className="h-auto w-full rounded-button bg-navy"
          src="/brand/logo_horizontal_fond_sombre.png"
          width={690}
          height={250}
          alt="Stratéo — Votre stratégie digitale, intelligemment."
        />
        <h1 className="mt-2 text-h2 font-semibold">Stratéo est en cours de construction</h1>
        <p className="text-fg-muted">
          Audit digital, Stratéo Score explicable, recommandations et plans d’action pour les entreprises, créateurs et
          Social Media Managers. Les fonctionnalités seront ouvertes au fur et à mesure qu’elles seront testées.
        </p>
        <ThemeSwitch value={theme} onChange={onThemeChange} />
        <a className="text-secondary font-medium text-primary-fg underline underline-offset-4" href="#/design-system">
          Voir le Design System
        </a>
        {LABORATOIRE_ENABLED ? (
          <a className="text-secondary font-medium text-primary-fg underline underline-offset-4" href={LABORATOIRE_ROUTE}>
            Ouvrir le laboratoire des moteurs (outil interne)
          </a>
        ) : null}
      </Card>
    </main>
  );
}
