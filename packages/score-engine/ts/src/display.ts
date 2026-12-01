import { coverageLevel, scoreLevel } from './levels.ts';

const roundHalfUp = (value: number, decimals: number): number => {
  const f = 10 ** decimals;
  return Math.floor(value * f + 0.5) / f;
};

const toFr = (value: number, decimals: number): string => value.toFixed(decimals).replace('.', ',');

/**
 * Formate une valeur 0–100 en français. Arrondi entier par défaut ; si l'arrondi
 * changerait le niveau (ex. 79,6 → 80 « Très bon » alors que la valeur est « Bon »),
 * ajoute une puis deux décimales, puis tronque. null → « N/D ».
 */
export function formatScoreFr(value: number | null, kind: 'score' | 'coverage' = 'score'): string {
  if (value === null) return 'N/D';
  const level = kind === 'score' ? scoreLevel : coverageLevel;
  const expected = level(value);
  for (let decimals = 0; decimals <= 2; decimals += 1) {
    const rounded = roundHalfUp(value, decimals);
    if (level(rounded) === expected) return toFr(rounded, decimals);
  }
  return toFr(Math.floor(value * 100) / 100, 2);
}

/** Fiabilité 0–1 affichée en pourcentage entier (indicatif). */
export function formatReliabilityFr(value: number | null): string {
  if (value === null) return 'N/D';
  return `${toFr(roundHalfUp(value * 100, 0), 0)} %`;
}
