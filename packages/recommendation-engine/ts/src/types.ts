/** Types du moteur de recommandations. Miroir de packages/recommendation-engine/dart/lib/src/types.dart. */

export type NumericOp = 'lt' | 'lte' | 'gt' | 'gte' | 'eq' | 'neq';
export type FactOp = NumericOp | 'is_true' | 'is_false' | 'present' | 'absent';
export type CriterionStatus = 'evaluated' | 'unavailable' | 'not_applicable';

export type Condition =
  | { readonly criterion: string; readonly op: NumericOp; readonly value: number }
  | { readonly criterion: string; readonly status: CriterionStatus }
  | { readonly fact: string; readonly op: FactOp; readonly value?: number }
  | { readonly all: readonly Condition[] }
  | { readonly any: readonly Condition[] }
  | { readonly not: Condition };

export type RuleBasis =
  | 'observation'
  | 'criterion'
  | 'objective'
  | 'trend'
  | 'standard'
  | 'platform_guideline'
  | 'convention'
  | 'missing_data';

export type Override = 'critical' | 'confidentiality';
export type Effort = 'low' | 'medium' | 'high';

export interface PriorityInputs {
  readonly impact: number;
  readonly urgency: number;
  readonly ease: number;
  readonly affordability: number;
}

export interface Rule {
  readonly id: string;
  readonly criterion_id: string;
  readonly title: string;
  readonly action: string;
  readonly when: Condition;
  readonly basis: RuleBasis;
  readonly requires_evidence: boolean;
  readonly priority: PriorityInputs;
  readonly effort: Effort;
  readonly cost_fcfa: number | null;
  readonly kpi: string;
  readonly platforms?: readonly string[];
  readonly sectors?: readonly string[];
  readonly exclude_sectors?: readonly string[];
  readonly override?: Override;
  readonly example?: string;
}

export interface RuleSet {
  readonly version: string;
  readonly framework_version: string;
  readonly rules: readonly Rule[];
}

export interface FactDefinition {
  readonly key: string;
  readonly type: 'boolean' | 'number';
  readonly unit: string;
  readonly source: string;
  readonly description: string;
  readonly criteria: readonly string[];
}

/** Sous-ensemble du référentiel nécessaire (compatible avec Framework du score-engine). */
export interface FrameworkInfo {
  readonly version: string;
  readonly dimensions: readonly {
    readonly id: string;
    readonly weight: number;
    readonly criteria: readonly { readonly id: string; readonly label: string }[];
  }[];
  readonly platform_weights: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

export interface CriterionState {
  readonly status: CriterionStatus;
  readonly score: number | null;
  readonly evidenceIds?: readonly string[];
}

export interface FactValue {
  readonly value: number | boolean;
  readonly evidenceIds?: readonly string[];
}

export interface RecommendationInput {
  readonly framework: FrameworkInfo;
  readonly platform?: string | null;
  readonly sector?: string | null;
  /** Critères évalués ou tentés par l'audit ; un critère absent est hors périmètre (aucune règle de statut ne s'y applique). */
  readonly criteria: Readonly<Record<string, CriterionState>>;
  /** Faits absents = N/D : toute condition qui les utilise est fausse (sauf « absent »). */
  readonly facts: Readonly<Record<string, FactValue>>;
}

/** Une condition satisfaite, présentée à l'utilisateur pour justifier le conseil. */
export interface Reason {
  readonly kind: 'criterion_score' | 'criterion_status' | 'fact';
  readonly subject: string;
  readonly label: string;
  readonly op: string;
  readonly threshold: number | string | null;
  readonly actual: number | boolean | string | null;
  readonly unit: string;
}

export type PriorityLevel = 'very_high' | 'high' | 'medium' | 'low';

export interface Recommendation {
  readonly ruleId: string;
  readonly criterionId: string;
  readonly dimensionId: string;
  readonly title: string;
  readonly action: string;
  readonly kpi: string;
  readonly example: string | null;
  readonly basis: RuleBasis;
  readonly evidenceIds: readonly string[];
  readonly impact: number;
  readonly urgency: number;
  readonly ease: number;
  readonly affordability: number;
  /** 0,4 impact + 0,3 urgence + 0,2 facilité + 0,1 accessibilité financière (non arrondi). */
  readonly priority: number;
  readonly priorityLevel: PriorityLevel;
  readonly override: Override | null;
  readonly effort: Effort;
  readonly costFcfa: number | null;
  readonly reasons: readonly Reason[];
}

export type SkipReason = 'no_evidence';

export interface RecommendationResult {
  readonly rulesVersion: string;
  readonly recommendations: readonly Recommendation[];
  /** Règles dont la condition est vraie mais qui ne peuvent être justifiées par une preuve. */
  readonly suppressed: readonly { readonly ruleId: string; readonly reason: SkipReason }[];
}

export class RecommendationInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecommendationInputError';
  }
}
