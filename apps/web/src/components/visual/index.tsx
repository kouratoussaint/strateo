import { scoreLevel, type ScoreLevel } from '@strateo/score-engine';
import type { LucideIcon } from 'lucide-react';
import { useId, type CSSProperties } from 'react';
import { cn } from '../../lib/cn';
import { SOCIAL_PATHS } from './social-paths';

/**
 * Éléments visuels de la direction artistique (ADR-0055) : tuiles d'icônes en dégradé, pastilles des réseaux,
 * avatars d'espace, anneaux de score et barres en dégradé. Tous décoratifs ou doublés d'un texte : la couleur ne
 * porte jamais seule une information.
 */

export type Tone = 'violet' | 'mint' | 'blue' | 'yellow' | 'red' | 'pink';

/** Dégradés par ton : [début, fin, couleur de l'icône posée dessus]. */
export const TONES: Readonly<Record<Tone, readonly [string, string, string]>> = {
  violet: ['#7B5CFF', '#5135E0', '#FFFFFF'],
  mint: ['#6BF0CF', '#2BB596', '#041B3D'],
  blue: ['#5AAEFF', '#2F6FE0', '#FFFFFF'],
  yellow: ['#FFD77A', '#F5A524', '#041B3D'],
  red: ['#F27484', '#C23347', '#FFFFFF'],
  pink: ['#F07BD9', '#A146F0', '#FFFFFF'],
};

const gradient = (tone: Tone, angle = 135) => `linear-gradient(${angle}deg, ${TONES[tone][0]}, ${TONES[tone][1]})`;

type IconTileProps = {
  icon: LucideIcon;
  tone?: Tone;
  /** solid : dégradé plein ; soft : fond teinté, icône colorée. */
  variant?: 'solid' | 'soft';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

const TILE_SIZES = {
  sm: 'size-9 rounded-[10px] [&>svg]:size-5',
  md: 'size-11 rounded-xl [&>svg]:size-6',
  lg: 'size-14 rounded-2xl [&>svg]:size-7',
};

/** Tuile d'icône décorative (le libellé voisin porte le sens). */
export function IconTile({ icon: Icon, tone = 'violet', variant = 'solid', size = 'md', className }: IconTileProps) {
  const style: CSSProperties =
    variant === 'solid'
      ? {
          background: gradient(tone),
          color: TONES[tone][2],
          boxShadow: `0 6px 18px -6px ${TONES[tone][1]}`,
        }
      : {
          background: `color-mix(in srgb, ${TONES[tone][0]} 18%, transparent)`,
          color: TONES[tone][0],
        };
  return (
    <span aria-hidden className={cn('inline-grid shrink-0 place-items-center', TILE_SIZES[size], className)} style={style}>
      <Icon strokeWidth={2} />
    </span>
  );
}

const SOCIAL_BG: Readonly<Record<string, string>> = {
  Facebook: '#0866FF',
  Instagram: 'radial-gradient(circle at 30% 107%, #FDF497 0%, #FD5949 45%, #D6249F 60%, #285AEB 90%)',
  TikTok: '#000000',
  LinkedIn: '#0A66C2',
  YouTube: '#FF0000',
};

/** Pastille d'un réseau social. Avec `label`, elle est annoncée ; sinon décorative (le nom est écrit à côté). */
/** Nom canonique d'une plateforme (« instagram » → « Instagram »). */
export const canonicalPlatform = (p: string): string =>
  ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube'].find((x) => x.toLowerCase() === p.trim().toLowerCase()) ?? p;

export function SocialIcon({
  platform,
  size = 28,
  label,
  className,
}: {
  platform: string;
  size?: number;
  label?: boolean;
  className?: string;
}) {
  platform = canonicalPlatform(platform);
  const path = SOCIAL_PATHS[platform];
  const a11y = label ? { role: 'img', 'aria-label': platform } : { 'aria-hidden': true };
  return (
    <span
      {...a11y}
      title={label ? platform : undefined}
      className={cn('inline-grid shrink-0 place-items-center rounded-full text-white ring-2 ring-surface', className)}
      style={{
        width: size,
        height: size,
        background: SOCIAL_BG[platform] ?? 'var(--st-primary)',
      }}
    >
      {path ? (
        <svg viewBox="0 0 24 24" width={size * 0.56} height={size * 0.56} fill="currentColor" aria-hidden>
          <path d={path} />
        </svg>
      ) : (
        <span className="font-bold leading-none" style={{ fontSize: size * 0.42 }}>
          {platform === 'LinkedIn' ? 'in' : platform.slice(0, 1)}
        </span>
      )}
    </span>
  );
}

const AVATAR_TONES: readonly Tone[] = ['violet', 'blue', 'mint', 'pink', 'yellow'];

/** Initiales d'un nom d'espace : avant le tiret descriptif (« Maison Lysa — pagnes… » → « ML »). */
export function initials(name: string): string {
  const head = name.split(/\s[—–-]\s/)[0] ?? name;
  const words = head.split(/\s+/).filter((w) => /\p{L}|\p{N}/u.test(w));
  return words
    .slice(0, 2)
    .map((w) => [...w][0] ?? '')
    .join('')
    .toUpperCase();
}

const toneOf = (name: string): Tone => {
  const hash = [...name].reduce((h, c) => (h * 31 + (c.codePointAt(0) ?? 0)) >>> 0, 7);
  return AVATAR_TONES[hash % AVATAR_TONES.length] ?? 'violet';
};

/** Avatar d'un espace : logo du kit de marque s'il existe, sinon initiales sur un dégradé stable. Décoratif. */
export function WorkspaceAvatar({
  name,
  logoSrc,
  size = 48,
  className,
}: {
  name: string;
  logoSrc?: string | null;
  size?: number;
  className?: string;
}) {
  const tone = toneOf(name);
  return (
    <span
      aria-hidden
      className={cn('inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-bold ring-2 ring-white/15', className)}
      style={{
        width: size,
        height: size,
        background: logoSrc ? '#FFFFFF' : gradient(tone),
        color: TONES[tone][2],
        fontSize: size * 0.36,
      }}
    >
      {logoSrc ? <img src={logoSrc} alt="" className="size-full object-contain p-[12%]" /> : initials(name)}
    </span>
  );
}

/** Dégradé d'un niveau de score (Score Engine) ; gris pour N/D. */
export const LEVEL_TONES: Readonly<Record<ScoreLevel, Tone>> = {
  excellent: 'mint',
  very_good: 'mint',
  good: 'blue',
  needs_improvement: 'yellow',
  insufficient: 'red',
};

export const toneForScore = (score: number | null): Tone | null => (score === null ? null : LEVEL_TONES[scoreLevel(score)]);

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

/**
 * Petit anneau de score (listes, cartes). Valeur écrite au centre ; N/D jamais affiché comme 0. Pour la jauge
 * détaillée avec couverture et fiabilité, voir ScoreGauge.
 */
export function ScoreRing({
  score,
  size = 56,
  stroke = 6,
  label,
  decorative = false,
  onDark = false,
  className,
}: {
  score: number | null;
  size?: number;
  stroke?: number;
  label?: string;
  /** Valeur déjà écrite à côté : l'anneau n'est pas annoncé. */
  decorative?: boolean;
  /** Posé sur un fond sombre fixe (en-tête de marque) : texte blanc dans les deux thèmes. */
  onDark?: boolean;
  className?: string;
}) {
  const id = useId();
  const tone = toneForScore(score);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const shown = score === null ? 'N/D' : nf.format(score);
  return (
    <span
      {...(decorative
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': label ?? (score === null ? 'Score non disponible' : `Score ${shown} sur 100`) })}
      className={cn('relative inline-grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <defs>
          {tone ? (
            <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={TONES[tone][0]} />
              <stop offset="1" stopColor={TONES[tone][1]} />
            </linearGradient>
          ) : null}
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={onDark ? 'rgb(255 255 255 / 0.18)' : 'var(--st-border)'} strokeWidth={stroke} />
        {tone && score !== null ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={`url(#${id})`}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - score / 100)}
          />
        ) : null}
      </svg>
      <span aria-hidden className="relative flex flex-col items-center leading-none">
        <span className={onDark ? 'font-bold text-white' : 'font-bold text-fg'} style={{ fontSize: size * (score === null ? 0.24 : 0.3) }}>
          {shown}
        </span>
        {score !== null && size >= 52 ? (
          <span className={onDark ? 'text-white/70' : 'text-fg-muted'} style={{ fontSize: size * 0.15 }}>
            /100
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** Barre de progression en dégradé (décorative : la valeur est écrite à côté). */
export function GradientBar({ value, tone, className }: { value: number | null; tone?: Tone | null; className?: string }) {
  const t = tone ?? toneForScore(value);
  return (
    <span aria-hidden className={cn('block h-2 w-full overflow-hidden rounded-full bg-border', className)}>
      {value !== null && t ? (
        <span
          className="block h-full rounded-full"
          style={{
            width: `${Math.max(2, Math.min(100, value))}%`,
            background: gradient(t, 90),
          }}
        />
      ) : null}
    </span>
  );
}
