import type { Framework } from '@strateo/score-engine';
import reference from '../../../../frameworks/reference.json';

/** Référentiel du Stratéo Score versionné dans le dépôt (frameworks/reference.json). */
export const FRAMEWORK = reference as unknown as Framework;

export const DIMENSION_LABELS: Readonly<Record<string, string>> = {
  profile: 'Profil',
  visual: 'Visuel',
  content: 'Contenu',
  engagement: 'Engagement',
  regularity: 'Régularité',
  commerce: 'Commerce',
  seo: 'Référencement',
  service: 'Service client',
};

const CRITERIA = new Map(FRAMEWORK.dimensions.flatMap((d) => d.criteria.map((c) => [c.id, { ...c, dimensionId: d.id }] as const)));

export const criterionLabel = (id: string): string => CRITERIA.get(id)?.label ?? id;
export const criterionDimension = (id: string): string | null => CRITERIA.get(id)?.dimensionId ?? null;
