import { coverageLevel, reachesThreshold, scoreLevel } from './levels.ts';
import { criterionReliability } from './reliability.ts';
import {
  ScoreInputError,
  type CriterionInput,
  type DimensionResult,
  type Framework,
  type ScoreInputIssue,
  type ScoreOptions,
  type ScoreResult,
  type ScoreStatus,
} from './types.ts';

export const DEFAULT_PARTIAL_THRESHOLD = 80;

/** Valide les entrées sans rien corriger. L'ordre des anomalies est déterministe. */
export function validateInputs(
  framework: Framework,
  inputs: readonly CriterionInput[],
  options: ScoreOptions = {},
): ScoreInputIssue[] {
  const issues: ScoreInputIssue[] = [];
  const platform = options.platform ?? null;
  if (platform !== null && !Object.prototype.hasOwnProperty.call(framework.platform_weights, platform)) {
    issues.push({ code: 'UNKNOWN_PLATFORM', criterionId: null, message: `Plateforme inconnue : ${platform}` });
  }

  const known = new Set<string>();
  for (const d of framework.dimensions) for (const c of d.criteria) known.add(c.id);

  const seen = new Set<string>();
  for (const input of inputs) {
    const id = input.criterionId;
    if (!known.has(id)) {
      issues.push({ code: 'UNKNOWN_CRITERION', criterionId: id, message: `Critère inconnu : ${id}` });
      continue;
    }
    if (seen.has(id)) {
      issues.push({ code: 'DUPLICATE_CRITERION', criterionId: id, message: `Critère fourni plusieurs fois : ${id}` });
      continue;
    }
    seen.add(id);

    if (input.status === 'evaluated') {
      if (input.score === null) {
        issues.push({ code: 'SCORE_REQUIRED', criterionId: id, message: `Note requise pour un critère évalué : ${id}` });
      } else if (!Number.isFinite(input.score) || input.score < 0 || input.score > 100) {
        issues.push({ code: 'SCORE_OUT_OF_RANGE', criterionId: id, message: `Note hors de [0 ; 100] : ${id}` });
      }
      if ((input.evidence ?? []).length === 0) {
        issues.push({ code: 'EVIDENCE_REQUIRED', criterionId: id, message: `Preuve requise pour un critère évalué : ${id}` });
      }
    } else if (input.score !== null) {
      issues.push({ code: 'SCORE_MUST_BE_NULL', criterionId: id, message: `Un critère N/D ou N/A n'a pas de note : ${id}` });
    }

    for (const e of input.evidence ?? []) {
      const c = e.confidence;
      if (c !== undefined && c !== null && (!Number.isFinite(c) || c < 0 || c > 1)) {
        issues.push({ code: 'INVALID_CONFIDENCE', criterionId: id, message: `Confiance hors de [0 ; 1] : ${id}/${e.id}` });
      }
    }
    const m = input.methodCoefficient;
    if (m !== undefined && m !== null && (!Number.isFinite(m) || m <= 0 || m > 1)) {
      issues.push({ code: 'INVALID_METHOD_COEFFICIENT', criterionId: id, message: `Coefficient de méthode hors de ]0 ; 1] : ${id}` });
    }
  }
  return issues;
}

/**
 * Calcule le Stratéo Score (ADR-0005). Un critère absent des entrées est traité comme N/D.
 * Ordre des opérations figé pour la parité Dart/TS : ne pas réordonner les sommes.
 */
export function computeScore(
  framework: Framework,
  inputs: readonly CriterionInput[],
  options: ScoreOptions = {},
): ScoreResult {
  const issues = validateInputs(framework, inputs, options);
  if (issues.length > 0) throw new ScoreInputError(issues);

  const platform = options.platform ?? null;
  const platformWeights = platform !== null ? framework.platform_weights[platform] : undefined;
  const publishThreshold = options.publishThreshold ?? framework.coverage_min;
  const partialThreshold = options.partialThreshold ?? DEFAULT_PARTIAL_THRESHOLD;

  const byId = new Map<string, CriterionInput>();
  for (const input of inputs) byId.set(input.criterionId, input);

  let globalNumerator = 0;
  let globalDenominator = 0;
  let effectiveEvaluated = 0;
  let effectiveApplicable = 0;
  let reliabilityNumerator = 0;
  let evaluatedCount = 0;
  let unavailableCount = 0;
  let notApplicableCount = 0;
  const dimensions: DimensionResult[] = [];

  for (const dimension of framework.dimensions) {
    const weight = platformWeights !== undefined ? (platformWeights[dimension.id] ?? 0) : dimension.weight;
    const excluded = weight === 0;
    let scoreWeighted = 0;
    let evaluatedWeight = 0;
    let applicableWeight = 0;
    let dEvaluated = 0;
    let dUnavailable = 0;
    let dNotApplicable = 0;

    for (const criterion of dimension.criteria) {
      const input = byId.get(criterion.id);
      const status = input?.status ?? 'unavailable';
      if (status === 'not_applicable') {
        dNotApplicable += 1;
        continue;
      }
      applicableWeight += criterion.weight;
      const effective = (weight * criterion.weight) / 100;
      if (!excluded) effectiveApplicable += effective;

      if (status === 'evaluated' && input !== undefined && input.score !== null) {
        dEvaluated += 1;
        scoreWeighted += input.score * criterion.weight;
        evaluatedWeight += criterion.weight;
        if (!excluded) {
          effectiveEvaluated += effective;
          reliabilityNumerator += effective * (criterionReliability(input) ?? 0);
        }
      } else {
        dUnavailable += 1;
      }
    }

    const dimensionScore = evaluatedWeight > 0 ? scoreWeighted / evaluatedWeight : null;
    const dimensionCoverage = applicableWeight > 0 ? (evaluatedWeight * 100) / applicableWeight : null;
    if (!excluded) {
      if (dimensionScore !== null) {
        globalNumerator += dimensionScore * weight;
        globalDenominator += weight;
      }
      evaluatedCount += dEvaluated;
      unavailableCount += dUnavailable;
      notApplicableCount += dNotApplicable;
    }
    dimensions.push({
      id: dimension.id,
      weight,
      excluded,
      score: dimensionScore,
      coverage: dimensionCoverage,
      evaluatedCount: dEvaluated,
      unavailableCount: dUnavailable,
      notApplicableCount: dNotApplicable,
    });
  }

  const coverage = effectiveApplicable > 0 ? (effectiveEvaluated * 100) / effectiveApplicable : null;
  const computed = globalDenominator > 0 ? globalNumerator / globalDenominator : null;
  const reliability = effectiveEvaluated > 0 ? reliabilityNumerator / effectiveEvaluated : null;

  let status: ScoreStatus;
  if (coverage === null) status = 'unavailable';
  else if (!reachesThreshold(coverage, publishThreshold) || computed === null) status = 'insufficient_coverage';
  else if (!reachesThreshold(coverage, partialThreshold)) status = 'partial';
  else status = 'published';

  const globalScore = status === 'published' || status === 'partial' ? computed : null;

  return {
    frameworkVersion: framework.version,
    platform,
    weightsSource: platformWeights !== undefined ? 'platform' : 'general',
    status,
    globalScore,
    scoreLevel: globalScore !== null ? scoreLevel(globalScore) : null,
    coverage,
    coverageLevel: coverage !== null ? coverageLevel(coverage) : null,
    reliability,
    dimensions,
    evaluatedCount,
    unavailableCount,
    notApplicableCount,
  };
}
