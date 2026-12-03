import {
  COVERAGE_LEVEL_LABELS_FR,
  SCORE_LEVEL_LABELS_FR,
  coverageLevel as coverageLevelOf,
  formatReliabilityFr,
  formatScoreFr,
  scoreLevel,
  type ScoreLevel,
  type ScoreStatus,
} from '@strateo/score-engine';
import { useId, type CSSProperties } from 'react';
import { cn } from '../../lib/cn';
import { LEVEL_TONES, TONES } from '../visual';
import { Badge } from './badge';

const ringStops = (level: ScoreLevel) => TONES[LEVEL_TONES[level]];

const UNPUBLISHED_REASON: Partial<Record<ScoreStatus, string>> = {
  insufficient_coverage: 'Données insuffisantes pour publier un score : moins de 40 % des critères ont pu être évalués.',
  unavailable: 'Aucun critère applicable n’a pu être évalué pour cet audit.',
};

export type ScoreGaugeProps = {
  /** Score global non arrondi ; null s'il n'est pas publiable (N/D). */
  score: number | null;
  coverage: number | null;
  status: ScoreStatus;
  reliability?: number | null;
  /** Nom accessible du groupe (utile si plusieurs jauges sont affichées). */
  label?: string;
  className?: string;
};

const SIZE = 168;
const STROKE = 14;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Jauge du Stratéo Score : valeur, niveau, couverture et fiabilité affichés en texte
 * (la couleur n'est jamais le seul porteur d'information). N/D n'est jamais affiché comme 0.
 */
export function ScoreGauge({ score, coverage, status, reliability = null, label = 'Stratéo Score', className }: ScoreGaugeProps) {
  const level = score !== null ? scoreLevel(score) : null;
  // L'état final est rendu immédiatement (impression, onglet en arrière-plan, mouvement réduit) ;
  // l'animation CSS part de l'anneau vide et s'arrête sur cette valeur.
  const offset = score !== null ? CIRCUMFERENCE * (1 - score / 100) : CIRCUMFERENCE;
  const ringStyle = { '--st-ring-from': `${CIRCUMFERENCE}` } as CSSProperties;
  const gradientId = useId();

  return (
    <div role="group" aria-label={label} className={cn('flex flex-col items-center gap-3 text-center', className)}>
      <div className="relative" style={{ width: SIZE, height: SIZE }}>
        {level ? (
          <span
            aria-hidden
            className="absolute inset-0 rounded-full opacity-40 blur-xl"
            style={{ background: ringStops(level)[0] }}
          />
        ) : null}
        <svg aria-hidden width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="relative -rotate-90">
          {level ? (
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor={ringStops(level)[0]} />
                <stop offset="1" stopColor={ringStops(level)[1]} />
              </linearGradient>
            </defs>
          ) : null}
          <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS - STROKE / 2} fill="var(--st-surface)" />
          <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="var(--st-border)" strokeWidth={STROKE} />
          {level ? (
            <circle
              data-testid="score-ring"
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              stroke={`url(#${gradientId})`}
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={offset}
              style={ringStyle}
              className="animate-[st-ring_var(--st-motion-score)_ease-out] motion-reduce:animate-none"
            />
          ) : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span data-testid="score-value" className="text-[2.75rem] leading-none font-bold text-fg">{formatScoreFr(score)}</span>
          {score !== null ? <span className="text-secondary text-fg-muted">sur 100</span> : null}
        </div>
      </div>

      {level ? (
        <p className="text-h3 font-medium text-fg">{SCORE_LEVEL_LABELS_FR[level]}</p>
      ) : (
        <p className="max-w-xs text-secondary text-fg-muted">{UNPUBLISHED_REASON[status] ?? 'Score non disponible.'}</p>
      )}

      {status === 'partial' ? (
        <Badge tone="warning" title="Moins de 80 % des critères évalués">
          Score partiel
        </Badge>
      ) : null}

      <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-1 text-secondary">
        <dt className="text-fg-muted">Couverture</dt>
        <dd className="text-fg">
          {coverage === null
            ? 'N/D'
            : `${formatScoreFr(coverage, 'coverage')} % · ${COVERAGE_LEVEL_LABELS_FR[coverageLevelOf(coverage)]}`}
        </dd>
        <dt className="text-fg-muted">Fiabilité indicative</dt>
        <dd className="text-fg">{formatReliabilityFr(reliability)}</dd>
      </dl>
    </div>
  );
}

