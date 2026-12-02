import type { StoredRecommendation } from '../data/audits';

export const PRIORITY_LABELS: Readonly<Record<NonNullable<StoredRecommendation['priorityLevel']>, string>> = {
  very_high: 'Priorité très haute',
  high: 'Priorité haute',
  medium: 'Priorité moyenne',
  low: 'Priorité basse',
};

export const PRIORITY_TONES = { very_high: 'danger', high: 'warning', medium: 'info', low: 'neutral' } as const;

export const EFFORT_LABELS: Readonly<Record<NonNullable<StoredRecommendation['effort']>, string>> = {
  low: 'Effort faible',
  medium: 'Effort moyen',
  high: 'Effort important',
};

export const EVIDENCE_SOURCE_LABELS: Readonly<Record<string, string>> = {
  api: 'API officielle',
  export: 'Export du réseau',
  public_verified: 'Donnée publique vérifiée',
  screenshot: 'Capture d’écran',
  manual_entry: 'Saisie manuelle',
  ocr: 'Lecture automatique (OCR)',
  ai_qualitative: 'Appréciation IA',
};

export const BASIS_LABELS: Readonly<Record<string, string>> = {
  observation: 'Constat',
  criterion: 'Critère du référentiel',
  objective: 'Objectif de l’activité',
  trend: 'Tendance',
  standard: 'Norme',
  platform_guideline: 'Recommandation du réseau',
  convention: 'Convention à calibrer',
  missing_data: 'Donnée manquante',
};

const fcfa = new Intl.NumberFormat('fr-FR');
export const formatFcfa = (v: number | null): string => (v === null ? 'Coût non estimé' : v === 0 ? 'Sans coût direct' : `Environ ${fcfa.format(v)} FCFA`);
