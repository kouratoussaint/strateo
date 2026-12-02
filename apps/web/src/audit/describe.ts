import type { Reason } from '@strateo/recommendation-engine';

const OPS: Readonly<Record<string, string>> = {
  lt: 'inférieur à',
  lte: 'au plus',
  gt: 'supérieur à',
  gte: 'au moins',
  eq: 'égal à',
  neq: 'différent de',
};

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

function value(v: number | boolean | string | null, unit: string): string {
  if (v === null) return 'N/D';
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (typeof v === 'number') return `${nf.format(v)}${unit === 'percent' ? ' %' : ''}`;
  return v;
}

/** Justification lisible d'une condition (critère ou fait) ; aucune valeur inventée : N/D reste N/D. */
export function describeReason(r: Reason): string {
  if (r.op === 'is_true') return `${r.label} : oui`;
  if (r.op === 'is_false') return `${r.label} : non`;
  if (r.op === 'present') return `${r.label} : relevé`;
  if (r.op === 'absent') return `${r.label} : non relevé`;
  if (r.kind === 'criterion_status') return `${r.label} : ${r.actual === 'unavailable' ? 'non disponible' : String(r.actual)}`;
  const op = OPS[r.op];
  const actual = value(r.actual, r.unit);
  return op && r.threshold !== null ? `${r.label} : ${actual} (${op} ${value(r.threshold, r.unit)})` : `${r.label} : ${actual}`;
}

export const describeReasons = (reasons: readonly Reason[]): string => reasons.map(describeReason).join(' ; ');
