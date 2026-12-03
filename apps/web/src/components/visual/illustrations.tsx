import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { cn } from '../../lib/cn';

/**
 * Illustrations originales de Stratéo (ADR-0055), dessinées pour l'application aux couleurs de la marque :
 * aucune licence tierce, décoratives (aria-hidden), légères (SVG). Pas de visage, pas de chiffre : rien qui puisse
 * passer pour une donnée.
 */

type Props = { className?: string };

/** Tableau de bord stylisé : écran, barres, courbe montante, anneau et étincelles. */
export function IllustrationGrowth({ className }: Props) {
  const p = useId().replace(/:/g, '');
  return (
    <svg aria-hidden viewBox="0 0 320 220" className={cn('h-auto w-full', className)} fill="none">
      <defs>
        <linearGradient id={`${p}v`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8B6FF7" />
          <stop offset="1" stopColor="#5135E0" />
        </linearGradient>
        <linearGradient id={`${p}m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6BF0CF" />
          <stop offset="1" stopColor="#2BB596" />
        </linearGradient>
        <linearGradient id={`${p}b`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#4699F5" stopOpacity=".35" />
          <stop offset="1" stopColor="#4699F5" />
        </linearGradient>
        <linearGradient id={`${p}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1D2650" />
          <stop offset="1" stopColor="#141B36" />
        </linearGradient>
        <radialGradient id={`${p}g`} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#6540F5" stopOpacity=".45" />
          <stop offset="1" stopColor="#6540F5" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="160" cy="118" rx="150" ry="100" fill={`url(#${p}g)`} />
      <rect x="44" y="34" width="200" height="146" rx="18" fill={`url(#${p}s)`} stroke="#3A4778" />
      <rect x="60" y="50" width="60" height="8" rx="4" fill="#3A4778" />
      <rect x="60" y="64" width="36" height="6" rx="3" fill="#2C3866" />
      {[26, 40, 34, 56, 70].map((h, i) => (
        <rect key={i} x={66 + i * 30} y={150 - h} width="16" height={h} rx="5" fill={i === 4 ? `url(#${p}m)` : `url(#${p}b)`} />
      ))}
      <path
        d="M62 128 C92 120 104 104 128 108 S170 96 186 82 S214 66 228 58"
        stroke={`url(#${p}v)`}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="228" cy="58" r="7" fill="#FFFFFF" stroke="#6540F5" strokeWidth="4" />
      <circle cx="262" cy="150" r="38" fill="#141B36" stroke="#2C3866" strokeWidth="2" />
      <circle cx="262" cy="150" r="27" stroke="#2C3866" strokeWidth="9" />
      <path d="M262 123 a27 27 0 1 1 -25.7 35.4" stroke={`url(#${p}m)`} strokeWidth="9" strokeLinecap="round" />
      <rect x="248" y="145" width="28" height="6" rx="3" fill="#B6C7E0" />
      <path d="M282 34l3.5 9 9 3.5-9 3.5-3.5 9-3.5-9-9-3.5 9-3.5z" fill="#FFC857" />
      <path d="M30 86l2.4 6 6 2.4-6 2.4-2.4 6-2.4-6-6-2.4 6-2.4z" fill="#59DFBE" />
      <circle cx="300" cy="96" r="4" fill="#8B6FF7" />
      <circle cx="24" cy="150" r="3" fill="#4699F5" />
    </svg>
  );
}

/** Dossier et loupe : rien à afficher pour l'instant (état vide). */
export function IllustrationEmptyFolder({ className }: Props) {
  const p = useId().replace(/:/g, '');
  return (
    <svg aria-hidden viewBox="0 0 220 170" className={cn('h-auto w-full', className)} fill="none">
      <defs>
        <linearGradient id={`${p}f`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#A08BFF" />
          <stop offset="1" stopColor="#5135E0" />
        </linearGradient>
        <linearGradient id={`${p}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7B5CFF" />
          <stop offset="1" stopColor="#4A2FD0" />
        </linearGradient>
        <radialGradient id={`${p}g`} cx=".5" cy=".55" r=".5">
          <stop offset="0" stopColor="#6540F5" stopOpacity=".35" />
          <stop offset="1" stopColor="#6540F5" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="110" cy="95" rx="105" ry="70" fill={`url(#${p}g)`} />
      <path d="M40 52a10 10 0 0 1 10-10h34l12 12h64a10 10 0 0 1 10 10v66a10 10 0 0 1-10 10H50a10 10 0 0 1-10-10z" fill={`url(#${p}b)`} />
      <rect x="52" y="60" width="100" height="58" rx="6" fill="#FFFFFF" opacity=".92" />
      <rect x="62" y="72" width="48" height="6" rx="3" fill="#C9BDFF" />
      <rect x="62" y="84" width="70" height="6" rx="3" fill="#E1DAFF" />
      <path d="M36 78a10 10 0 0 1 10-9h128a10 10 0 0 1 10 11l-6 50a10 10 0 0 1-10 9H52a10 10 0 0 1-10-9z" fill={`url(#${p}f)`} />
      <circle cx="148" cy="108" r="22" fill="#141B36" fillOpacity=".25" stroke="#FFFFFF" strokeWidth="7" />
      <path d="M164 124l18 18" stroke="#FFFFFF" strokeWidth="9" strokeLinecap="round" />
      <path d="M182 30l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#59DFBE" />
      <path d="M26 40l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#FFC857" />
      <circle cx="196" cy="70" r="3" fill="#8B6FF7" />
      <circle cx="22" cy="110" r="3" fill="#59DFBE" />
    </svg>
  );
}

/** Bandeau abstrait (vagues et points) derrière l'en-tête d'un espace. */
export function CoverPattern({ className }: Props) {
  const p = useId().replace(/:/g, '');
  return (
    <svg aria-hidden viewBox="0 0 800 200" preserveAspectRatio="xMidYMid slice" className={cn('size-full', className)}>
      <defs>
        <linearGradient id={`${p}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6540F5" />
          <stop offset=".55" stopColor="#3B47D9" />
          <stop offset="1" stopColor="#2A8FD8" />
        </linearGradient>
        <linearGradient id={`${p}w`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#59DFBE" stopOpacity=".0" />
          <stop offset=".5" stopColor="#59DFBE" stopOpacity=".55" />
          <stop offset="1" stopColor="#59DFBE" stopOpacity=".0" />
        </linearGradient>
      </defs>
      <rect width="800" height="200" fill={`url(#${p}a)`} />
      <path d="M0 150 C160 90 300 190 460 120 S700 60 800 100 V200 H0Z" fill="#FFFFFF" opacity=".07" />
      <path d="M0 120 C180 60 320 160 480 90 S720 40 800 70" stroke={`url(#${p}w)`} strokeWidth="3" fill="none" />
      <path d="M0 175 C200 120 360 200 520 150 S740 110 800 130" stroke="#FFFFFF" strokeOpacity=".18" strokeWidth="2" fill="none" />
      {Array.from({ length: 18 }, (_, i) => (
        <circle key={i} cx={560 + (i % 6) * 34} cy={24 + Math.floor(i / 6) * 26} r="3" fill="#FFFFFF" opacity=".22" />
      ))}
      <circle cx="120" cy="40" r="60" fill="#FFFFFF" opacity=".05" />
    </svg>
  );
}

/** Icône mise en scène (états vides) : halo, tuile en dégradé et étincelles autour d'une icône Lucide. */
export function IllustratedIcon({ icon: Icon, className }: Props & { icon: LucideIcon }) {
  const p = useId().replace(/:/g, '');
  return (
    <span aria-hidden className={cn('relative inline-grid size-36 place-items-center', className)}>
      <svg viewBox="0 0 144 144" className="absolute inset-0 size-full" fill="none">
        <defs>
          <radialGradient id={`${p}g`} cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="#6540F5" stopOpacity=".4" />
            <stop offset="1" stopColor="#6540F5" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="72" cy="72" r="70" fill={`url(#${p}g)`} />
        <circle cx="72" cy="72" r="52" stroke="#8B6FF7" strokeOpacity=".25" strokeDasharray="4 6" />
        <path d="M120 22l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#59DFBE" />
        <path d="M20 96l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#FFC857" />
        <circle cx="122" cy="104" r="3.5" fill="#4699F5" />
        <circle cx="26" cy="36" r="3" fill="#8B6FF7" />
      </svg>
      <span
        className="relative grid size-20 place-items-center rounded-[22px] text-white"
        style={{ background: 'linear-gradient(135deg, #8B6FF7, #5135E0)', boxShadow: '0 14px 30px -12px #5135E0' }}
      >
        <Icon className="size-10" strokeWidth={1.75} />
      </span>
    </span>
  );
}
