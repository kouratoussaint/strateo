/**
 * Affichage des mesures du laboratoire. Les moteurs n'arrondissent jamais : l'arrondi
 * (2 décimales au plus) n'a lieu qu'ici, à l'affichage. N/D n'est jamais affiché comme 0.
 */
const NUMBER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const NBSP = '\u00a0';

export const ND = 'N/D';

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? ND : NUMBER.format(value);
}

/** Unités des métriques (analytics-engine) et des faits (catalogue des recommandations). */
export function formatWithUnit(value: number | boolean | null | undefined, unit: string): string {
  if (value === null || value === undefined) return ND;
  if (typeof value === 'boolean') return value ? 'oui' : 'non';
  const n = NUMBER.format(value);
  switch (unit) {
    case 'percent':
      return `${n}${NBSP}%`;
    case 'per_week':
      return `${n} par semaine`;
    case 'days':
      return `${n}${NBSP}j`;
    case 'hours':
      return `${n}${NBSP}h`;
    case 'ratio':
      return `×${NBSP}${n}`;
    case 'score':
      return `${n}/100`;
    default:
      return n;
  }
}

export const UNIT_SUFFIX: Readonly<Record<string, string>> = {
  percent: '%',
  per_week: 'par semaine',
  days: 'jours',
  hours: 'heures',
  ratio: 'rapport',
  count: 'nombre',
};

export function formatFcfa(value: number | null): string {
  if (value === null) return 'Coût non renseigné';
  if (value === 0) return 'Gratuit';
  return `${NUMBER.format(value)}${NBSP}FCFA`;
}
