import type { CriterionEvaluation } from '@strateo/audit-engine';
import { FACT_CATALOG, type Reason } from '@strateo/recommendation-engine';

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

/** Libellé d'un fait du catalogue (sa description), ou sa clé s'il est inconnu. */
export const factLabel = (key: string): string => FACT_CATALOG.get(key)?.description ?? key;

/**
 * Justification enregistrée d'un critère (ADR-0054) : ce qui a été observé, jamais la grille de notation.
 * Noté par la grille Core → conditions remplies ; évalué par une personne → sa note ; non disponible → ce qui manque.
 */
export function justificationOf(
  c: Pick<CriterionEvaluation, 'status' | 'origin' | 'reasons' | 'note' | 'missing'>,
  method: string,
): string | null {
  if (c.status === 'not_applicable') return null;
  if (c.origin === 'core') return describeReasons(c.reasons) || null;
  if (c.origin === 'assessment') return c.note;
  if (c.missing.length > 0) return `Données manquantes pour le noter : ${c.missing.map((k) => `« ${factLabel(k)} »`).join(', ')}.`;
  if (method !== 'algorithmic') return 'Évaluation humaine nécessaire : aucune donnée importée ne permet de noter ce critère.';
  return 'Les données fournies ne suffisent pas à noter ce critère.';
}
