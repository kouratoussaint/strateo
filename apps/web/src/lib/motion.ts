/**
 * Durées du mouvement (design/tokens.json, 05-ux-design) lues dans les variables CSS : elles valent 0 quand le
 * système (`prefers-reduced-motion`) ou le réglage « Animations réduites » de l'application réduisent les animations
 * (ADR-0028). Une seule source de vérité pour le CSS et les animations déclenchées par le code (ADR-0051).
 */
export type MotionToken =
  | 'tap'
  | 'tab'
  | 'modal'
  | 'theme'
  | 'shared'
  | 'navigation'
  | 'success'
  | 'audit-complete'
  | 'chart'
  | 'splash'
  | 'score';

/** Durée effective en millisecondes ; 0 si la variable est absente ou illisible (aucune animation). */
export function motionMs(token: MotionToken, root: Element | undefined = globalThis.document?.documentElement): number {
  if (!root || typeof getComputedStyle !== 'function') return 0;
  return parseDuration(getComputedStyle(root).getPropertyValue(`--st-motion-${token}`));
}

export function parseDuration(raw: string): number {
  const value = raw.trim();
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (value.endsWith('ms')) return n;
  if (value.endsWith('s')) return n * 1000;
  return n;
}

/** Destinations de la navigation principale : passer de l'une à l'autre est un changement d'onglet (180 ms). */
export const TAB_PATHS: ReadonlySet<string> = new Set(['/', '/clients', '/audits', '/conseils', '/outils', '/admin', '/profil']);

/**
 * Animation d'entrée d'une page (Web Animations API) : fondu entre onglets (token « tab »), fondu et montée de 8 px
 * vers un sous-écran (token « navigation »). Rien si la durée effective est nulle ou si l'API manque.
 */
export function animatePageChange(element: HTMLElement | null, from: string, to: string): Animation | null {
  if (!element || typeof element.animate !== 'function') return null;
  const tab = TAB_PATHS.has(from) && TAB_PATHS.has(to);
  const duration = motionMs(tab ? 'tab' : 'navigation');
  if (duration <= 0) return null;
  const offset = getComputedStyle(document.documentElement).getPropertyValue('--st-motion-offset').trim() || '8px';
  const frames: Keyframe[] = tab
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [
        { opacity: 0, transform: `translateY(${offset})` },
        { opacity: 1, transform: 'none' },
      ];
  return element.animate(frames, { id: 'st-page', duration, easing: 'ease-out' });
}
