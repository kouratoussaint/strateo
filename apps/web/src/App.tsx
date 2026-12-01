import { useEffect, useState } from 'react';
import { applyTheme, readThemePreference, writeThemePreference, type ThemePreference } from './theme/theme';

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Clair' },
  { value: 'dark', label: 'Sombre' },
  { value: 'system', label: 'Système' },
];

/**
 * Écran d'amorçage de la phase d'initialisation. Aucune donnée, statistique ni
 * fonctionnalité n'est simulée : les modules arrivent selon PLAN.md.
 */
export function App() {
  const [theme, setTheme] = useState<ThemePreference>(() => readThemePreference());

  useEffect(() => {
    applyTheme(theme);
    writeThemePreference(theme);
  }, [theme]);

  return (
    <>
      <a className="skip-link" href="#contenu">
        Aller au contenu
      </a>
      <main id="contenu" className="boot">
        <section className="boot__card" aria-labelledby="titre">
          <img
            className="boot__brand"
            src="/brand/logo_horizontal_fond_sombre.png"
            width={690}
            height={250}
            alt="Stratéo — Votre stratégie digitale, intelligemment."
          />
          <h1 id="titre">Stratéo est en cours de construction</h1>
          <p>
            Audit digital, Stratéo Score explicable, recommandations et plans d'action pour les entreprises, créateurs et
            Social Media Managers. Les fonctionnalités seront ouvertes au fur et à mesure qu'elles seront testées.
          </p>
          <fieldset className="theme-switch">
            <legend>Thème d'affichage</legend>
            {THEMES.map((t) => (
              <button key={t.value} type="button" aria-pressed={theme === t.value} onClick={() => setTheme(t.value)}>
                {t.label}
              </button>
            ))}
          </fieldset>
        </section>
      </main>
    </>
  );
}
