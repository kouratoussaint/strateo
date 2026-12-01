# Design System Stratéo

Source unique : `design/tokens.json` → `scripts/generate-tokens.mjs` → `apps/web/src/styles/tokens.css` et `apps/android/lib/design/tokens.g.dart` (contrôlé en CI). Décisions : ADR-0004.

## Web (React + Tailwind CSS 4, conventions shadcn/ui)
- Thème Tailwind branché sur les variables CSS des tokens (`apps/web/src/styles/global.css`) : `bg-surface`, `text-fg`, `text-fg-muted`, `bg-primary`/`text-on-primary`, `text-*-fg` (variantes de texte accessibles), `rounded-card`, `rounded-button`, `text-h1…text-secondary`.
- Composants (`apps/web/src/components/ui`) : `Button` (primaire, secondaire, fantôme, danger, icône avec libellé obligatoire, chargement annoncé), `TextField` (libellé, aide, erreur reliés), `Card`, `Badge`, `Alert` / `OfflineBanner`, `EmptyState`, `ErrorState`, `LoadingState`, `Skeleton`, `ScoreGauge`, `AuditProgress`. Icônes : Lucide.
- Galerie : `/#/design-system` (valeurs d'exemple uniquement).

## Règles
- Couleur jamais seule porteuse d'information : score, niveau, couverture et fiabilité toujours écrits.
- N/D affiché « N/D » avec la raison, jamais 0 ; « Score partiel » signalé sous 80 % de couverture.
- Progression d'audit : étapes réelles du pipeline uniquement, aucun pourcentage simulé.
- Messages : erreurs annoncées (`role="alert"`), informations polies (`role="status"`) ; aucun détail technique ; toujours une action de reprise.
- Mouvement : durées des tokens, `prefers-reduced-motion` respecté ; l'état final est rendu sans dépendre de l'animation (impression, onglet inactif).
- Cibles tactiles ≥ 48 px ; focus visible ; lien d'évitement.

## Tests
- Contrastes WCAG AA calculés depuis les tokens (Web et Android).
- Audit axe-core des pages (contraste exclu car non calculable dans jsdom).
- Comportements : chargement, erreurs, N/D, score partiel, étapes du pipeline.
