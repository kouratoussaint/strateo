/** Types du moteur d'audit (mode Core). Miroir de packages/audit-engine/dart/lib/src/types.dart. */
import type { InteractionComponent, Period, PostInput } from '@strateo/analytics-engine';
import type { EvidenceSource, ScoreResult } from '@strateo/score-engine';
import type { FactValue, Reason, RecommendationResult } from '@strateo/recommendation-engine';

export type AuditType = 'full' | 'profile' | 'visual' | 'text' | 'performance' | 'creative_ad' | 'prospect';

export type AuditStatus =
  | 'draft'
  | 'queued'
  | 'validating'
  | 'preprocessing'
  | 'analyzing'
  | 'scoring'
  | 'generating'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled';

/** Source d'une donnée : identifiant de preuve et nature (fiabilité conventionnelle du score). */
export interface SourceRef {
  readonly id: string;
  readonly source: EvidenceSource;
  /** Confiance 0–1 pour l'OCR. */
  readonly confidence?: number | null;
}

/**
 * Profil relevé (capture, saisie, export). Convention : champ absent (undefined) = non relevé (N/D) ;
 * null = relevé et vide ; valeur = relevée.
 */
export interface ProfileData extends SourceRef {
  readonly name?: string | null;
  readonly bio?: string | null;
  readonly category?: string | null;
  /** Section « coordonnées » du profil (téléphone, e-mail, WhatsApp…). */
  readonly contactText?: string | null;
  readonly location?: string | null;
  readonly hours?: string | null;
  readonly links?: readonly string[] | null;
  readonly photoPresent?: boolean | null;
  readonly coverPresent?: boolean | null;
  readonly servicesDescribed?: boolean | null;
  readonly catalogPresent?: boolean | null;
  readonly reviewsPresent?: boolean | null;
  readonly faqPresent?: boolean | null;
  readonly conversionPathPresent?: boolean | null;
}

export interface PostRecord extends PostInput {
  readonly caption?: string | null;
  /** Texte alternatif : undefined = non relevé. */
  readonly altText?: string | null;
}

export interface PostsData extends SourceRef {
  readonly items: readonly PostRecord[];
  /** true seulement si la liste contient toutes les publications de la période (ADR-0010). */
  readonly complete: boolean;
  readonly interactionComponents?: readonly InteractionComponent[];
}

export interface AccountData extends SourceRef {
  readonly followersStart?: number | null;
  readonly followersEnd?: number | null;
  readonly reach?: number | null;
  readonly interactions?: number | null;
}

export interface PreviousPeriodData extends SourceRef {
  readonly period: Period;
  readonly interactions: number | null;
}

/** Résumé d'une image analysée par le moteur visuel (sous-ensemble de ImageAnalysis). */
export interface ImageData extends SourceRef {
  readonly brandCoverage: number | null;
  readonly darkClipping: number;
  readonly lightClipping: number;
  readonly formats: readonly { readonly platform: string; readonly meetsRecommendedSize: boolean }[];
}

/** Contraste d'une zone de texte mesuré par le moteur visuel (regionContrast). */
export interface TextRegionData extends SourceRef {
  readonly ratio: number;
  readonly separable: boolean;
}

export interface BrandData extends SourceRef {
  readonly name?: string | null;
  readonly colors?: readonly string[];
  readonly fonts?: readonly string[];
}

export interface ObjectivesData extends SourceRef {
  readonly postsPerWeek?: number | null;
  /** Taux d'engagement visé (interactions ÷ portée × 100). */
  readonly engagementRateReach?: number | null;
  /** Taux d'engagement visé (interactions ÷ abonnés × 100). */
  readonly engagementRateFollowers?: number | null;
}

/** Fait saisi ou vérifié par l'utilisateur (clé du catalogue). */
export interface ManualFact extends SourceRef {
  readonly key: string;
  readonly value: number | boolean;
}

/** Évaluation humaine d'un critère hybride ou IA (échelle du kit). */
export interface Assessment extends SourceRef {
  readonly criterionId: string;
  readonly score: 0 | 25 | 50 | 75 | 100;
  readonly note?: string | null;
}

export interface AuditData {
  readonly type: AuditType;
  readonly platform: string | null;
  readonly sector: string | null;
  readonly period: Period;
  readonly utcOffsetMinutes?: number;
  readonly keywords?: readonly string[];
  readonly brand?: BrandData;
  readonly objectives?: ObjectivesData;
  readonly profile?: ProfileData;
  readonly posts?: PostsData;
  readonly account?: AccountData;
  readonly previous?: PreviousPeriodData;
  readonly images?: readonly ImageData[];
  readonly textRegions?: readonly TextRegionData[];
  readonly manualFacts?: readonly ManualFact[];
  readonly assessments?: readonly Assessment[];
}

export type CriterionOrigin = 'core' | 'assessment' | 'none';

export interface CriterionEvaluation {
  readonly criterionId: string;
  readonly dimensionId: string;
  readonly status: 'evaluated' | 'unavailable' | 'not_applicable';
  readonly score: number | null;
  readonly origin: CriterionOrigin;
  /** Base de la notation Core (observation, objectif, convention…) ; null hors Core. */
  readonly basis: string | null;
  /** Rang du palier retenu (0 = premier) ; null hors Core. */
  readonly band: number | null;
  readonly evidenceIds: readonly string[];
  readonly reasons: readonly Reason[];
  readonly note: string | null;
  /** Critère non disponible : faits de la grille Core non fournis, dans l'ordre de la grille (ADR-0054) ; vide sinon. */
  readonly missing: readonly string[];
}

export interface CoreAuditResult {
  readonly type: AuditType;
  readonly scope: readonly string[];
  readonly facts: Readonly<Record<string, FactValue>>;
  readonly criteria: readonly CriterionEvaluation[];
  readonly score: ScoreResult;
  readonly recommendations: RecommendationResult;
  /** État final du pipeline : completed si le score est publié en couverture élevée, sinon partial. */
  readonly finalStatus: 'completed' | 'partial';
}

export class AuditInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuditInputError';
  }
}
