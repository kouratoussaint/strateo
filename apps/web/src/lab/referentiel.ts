import type { Framework } from '@strateo/score-engine';
import reference from '../../../../frameworks/reference.json';
import sectors from '../../../../frameworks/sectors.json';

/** Référentiel du Stratéo Score tel qu'il est versionné dans le dépôt (frameworks/reference.json). */
export const FRAMEWORK = reference as unknown as Framework;

export const PLATFORMS: readonly string[] = Object.keys(FRAMEWORK.platform_weights);

/** Libellés d'affichage des 8 dimensions (les identifiants restent ceux du référentiel). */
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

const SECTOR_LABELS: Readonly<Record<string, string>> = {
  restaurant: 'Restauration',
  mode: 'Mode',
  education: 'Éducation',
  commerce: 'Commerce',
  services: 'Services',
  institution: 'Institution',
  association: 'Association',
  tourisme: 'Tourisme',
  immobilier: 'Immobilier',
  agence: 'Agence',
  createur: 'Créateur de contenu',
  artisanat: 'Artisanat',
  general: 'Général',
};

export const SECTORS: readonly { readonly id: string; readonly label: string; readonly focus: string }[] = Object.entries(
  sectors as Record<string, string>,
).map(([id, focus]) => ({ id, label: SECTOR_LABELS[id] ?? id, focus }));

export const dimensionLabel = (id: string): string => DIMENSION_LABELS[id] ?? id;
