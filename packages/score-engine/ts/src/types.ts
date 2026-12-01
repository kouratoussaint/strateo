/** Types du moteur Stratéo Score. Miroir exact de packages/score-engine/dart/lib/src/types.dart. */

export type CriterionMethod = 'algorithmic' | 'hybrid' | 'ai';

export interface FrameworkCriterion {
  readonly id: string;
  readonly label: string;
  readonly weight: number;
  readonly method: CriterionMethod;
}

export interface FrameworkDimension {
  readonly id: string;
  readonly weight: number;
  readonly criteria: readonly FrameworkCriterion[];
}

export interface Framework {
  readonly version: string;
  readonly dimensions: readonly FrameworkDimension[];
  readonly platform_weights: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly coverage_min: number;
  readonly calibration_required?: boolean;
}

/** evaluated = noté ; unavailable = N/D (reste au dénominateur) ; not_applicable = N/A (exclu). */
export type CriterionStatus = 'evaluated' | 'unavailable' | 'not_applicable';

export type EvidenceSource =
  | 'api'
  | 'export'
  | 'public_verified'
  | 'screenshot'
  | 'manual_entry'
  | 'ocr'
  | 'ai_qualitative';

export interface EvidenceInput {
  readonly id: string;
  readonly source: EvidenceSource;
  /** Confiance 0–1 (OCR, IA). Bornée par les coefficients conventionnels. */
  readonly confidence?: number | null;
  /** Par défaut true. Les preuves non indispensables n'entrent pas dans le minimum. */
  readonly indispensable?: boolean;
}

export interface CriterionInput {
  readonly criterionId: string;
  readonly status: CriterionStatus;
  readonly score: number | null;
  readonly evidence?: readonly EvidenceInput[];
  /** Coefficient conventionnel de la méthode (ex. IA qualitative). */
  readonly methodCoefficient?: number | null;
}

export interface ScoreOptions {
  /** Clé de platform_weights (ex. "Instagram"). Absente : poids généraux. */
  readonly platform?: string | null;
  /** Seuil de publication (défaut : framework.coverage_min). */
  readonly publishThreshold?: number;
  /** En dessous : score « partiel » (défaut 80). */
  readonly partialThreshold?: number;
}

export type ScoreStatus = 'published' | 'partial' | 'insufficient_coverage' | 'unavailable';

export type ScoreLevel = 'excellent' | 'very_good' | 'good' | 'needs_improvement' | 'insufficient';

export type CoverageLevel = 'insufficient' | 'partial' | 'acceptable' | 'high' | 'very_complete';

export interface DimensionResult {
  readonly id: string;
  /** Poids de dimension effectivement appliqué. */
  readonly weight: number;
  /** true si le poids appliqué vaut 0 (dimension exclue). */
  readonly excluded: boolean;
  readonly score: number | null;
  readonly coverage: number | null;
  readonly evaluatedCount: number;
  readonly unavailableCount: number;
  readonly notApplicableCount: number;
}

export interface ScoreResult {
  readonly frameworkVersion: string;
  readonly platform: string | null;
  readonly weightsSource: 'platform' | 'general';
  readonly status: ScoreStatus;
  /** Score global non arrondi ; null s'il n'est pas publiable. */
  readonly globalScore: number | null;
  readonly scoreLevel: ScoreLevel | null;
  readonly coverage: number | null;
  readonly coverageLevel: CoverageLevel | null;
  /** Fiabilité indicative 0–1 (coefficients conventionnels, pas une probabilité). */
  readonly reliability: number | null;
  readonly dimensions: readonly DimensionResult[];
  readonly evaluatedCount: number;
  readonly unavailableCount: number;
  readonly notApplicableCount: number;
}

export type ScoreErrorCode =
  | 'UNKNOWN_CRITERION'
  | 'DUPLICATE_CRITERION'
  | 'SCORE_REQUIRED'
  | 'SCORE_OUT_OF_RANGE'
  | 'SCORE_MUST_BE_NULL'
  | 'EVIDENCE_REQUIRED'
  | 'INVALID_CONFIDENCE'
  | 'INVALID_METHOD_COEFFICIENT'
  | 'UNKNOWN_PLATFORM';

export interface ScoreInputIssue {
  readonly code: ScoreErrorCode;
  readonly criterionId: string | null;
  readonly message: string;
}

export class ScoreInputError extends Error {
  readonly issues: readonly ScoreInputIssue[];
  constructor(issues: readonly ScoreInputIssue[]) {
    super(`Entrées de score invalides : ${issues.map((i) => i.code).join(', ')}`);
    this.name = 'ScoreInputError';
    this.issues = issues;
  }
}

export interface AuditSnapshot {
  readonly platform: string | null;
  readonly frameworkVersion: string;
  /** Mode d'audit (ex. "core", "ai") — « même méthode ». */
  readonly mode: string;
  /** Dates ISO 8601 (AAAA-MM-JJ ou date-heure). */
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly inputs: readonly CriterionInput[];
}

export type ComparabilityIssue =
  | 'PLATFORM_MISMATCH'
  | 'FRAMEWORK_VERSION_MISMATCH'
  | 'MODE_MISMATCH'
  | 'PERIOD_DURATION_MISMATCH'
  | 'INVALID_PERIOD'
  | 'NO_COMMON_CRITERIA';

export interface ComparisonResult {
  readonly comparable: boolean;
  readonly issues: readonly ComparabilityIssue[];
  /** Critères évalués dans les deux audits (ordre du référentiel). */
  readonly commonCriteria: readonly string[];
  /** true si au moins un critère a été écarté pour recalculer sur l'intersection. */
  readonly recomputedOnIntersection: boolean;
  readonly previous: ScoreResult | null;
  readonly current: ScoreResult | null;
  /** current − previous, seulement si les deux scores sont publiés. */
  readonly delta: number | null;
}
