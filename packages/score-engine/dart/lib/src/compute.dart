import 'levels.dart';
import 'reliability.dart';
import 'types.dart';

const double defaultPartialThreshold = 80;

/// Valide les entrées sans rien corriger. Ordre des anomalies déterministe (identique en TS).
List<ScoreInputIssue> validateInputs(Framework framework, List<CriterionInput> inputs, {String? platform}) {
  final issues = <ScoreInputIssue>[];
  if (platform != null && !framework.platformWeights.containsKey(platform)) {
    issues.add(ScoreInputIssue(ScoreErrorCode.unknownPlatform, null, 'Plateforme inconnue : $platform'));
  }
  final known = <String>{
    for (final d in framework.dimensions)
      for (final c in d.criteria) c.id,
  };
  final seen = <String>{};
  for (final input in inputs) {
    final id = input.criterionId;
    if (!known.contains(id)) {
      issues.add(ScoreInputIssue(ScoreErrorCode.unknownCriterion, id, 'Critère inconnu : $id'));
      continue;
    }
    if (seen.contains(id)) {
      issues.add(ScoreInputIssue(ScoreErrorCode.duplicateCriterion, id, 'Critère fourni plusieurs fois : $id'));
      continue;
    }
    seen.add(id);

    final score = input.score;
    if (input.status == CriterionStatus.evaluated) {
      if (score == null) {
        issues.add(ScoreInputIssue(ScoreErrorCode.scoreRequired, id, 'Note requise pour un critère évalué : $id'));
      } else if (!score.isFinite || score < 0 || score > 100) {
        issues.add(ScoreInputIssue(ScoreErrorCode.scoreOutOfRange, id, 'Note hors de [0 ; 100] : $id'));
      }
      if (input.evidence.isEmpty) {
        issues.add(ScoreInputIssue(ScoreErrorCode.evidenceRequired, id, 'Preuve requise pour un critère évalué : $id'));
      }
    } else if (score != null) {
      issues.add(ScoreInputIssue(ScoreErrorCode.scoreMustBeNull, id, "Un critère N/D ou N/A n'a pas de note : $id"));
    }

    for (final e in input.evidence) {
      final c = e.confidence;
      if (c != null && (!c.isFinite || c < 0 || c > 1)) {
        issues.add(ScoreInputIssue(ScoreErrorCode.invalidConfidence, id, 'Confiance hors de [0 ; 1] : $id/${e.id}'));
      }
    }
    final m = input.methodCoefficient;
    if (m != null && (!m.isFinite || m <= 0 || m > 1)) {
      issues.add(
        ScoreInputIssue(ScoreErrorCode.invalidMethodCoefficient, id, 'Coefficient de méthode hors de ]0 ; 1] : $id'),
      );
    }
  }
  return issues;
}

/// Calcule le Stratéo Score (ADR-0005). Un critère absent des entrées est N/D.
/// Ordre des opérations figé pour la parité avec TypeScript : ne pas réordonner les sommes.
ScoreResult computeScore(
  Framework framework,
  List<CriterionInput> inputs, {
  String? platform,
  double? publishThreshold,
  double? partialThreshold,
}) {
  final issues = validateInputs(framework, inputs, platform: platform);
  if (issues.isNotEmpty) throw ScoreInputError(issues);

  final platformWeights = platform != null ? framework.platformWeights[platform] : null;
  final publish = publishThreshold ?? framework.coverageMin;
  final partial = partialThreshold ?? defaultPartialThreshold;
  final byId = <String, CriterionInput>{for (final i in inputs) i.criterionId: i};

  double globalNumerator = 0;
  double globalDenominator = 0;
  double effectiveEvaluated = 0;
  double effectiveApplicable = 0;
  double reliabilityNumerator = 0;
  var evaluatedCount = 0;
  var unavailableCount = 0;
  var notApplicableCount = 0;
  final dimensions = <DimensionResult>[];

  for (final dimension in framework.dimensions) {
    final weight = platformWeights != null ? (platformWeights[dimension.id] ?? 0) : dimension.weight;
    final excluded = weight == 0;
    double scoreWeighted = 0;
    double evaluatedWeight = 0;
    double applicableWeight = 0;
    var dEvaluated = 0;
    var dUnavailable = 0;
    var dNotApplicable = 0;

    for (final criterion in dimension.criteria) {
      final input = byId[criterion.id];
      final status = input?.status ?? CriterionStatus.unavailable;
      if (status == CriterionStatus.notApplicable) {
        dNotApplicable += 1;
        continue;
      }
      applicableWeight += criterion.weight;
      final effective = (weight * criterion.weight) / 100;
      if (!excluded) effectiveApplicable += effective;

      final score = input?.score;
      if (status == CriterionStatus.evaluated && input != null && score != null) {
        dEvaluated += 1;
        scoreWeighted += score * criterion.weight;
        evaluatedWeight += criterion.weight;
        if (!excluded) {
          effectiveEvaluated += effective;
          reliabilityNumerator += effective * (criterionReliability(input) ?? 0);
        }
      } else {
        dUnavailable += 1;
      }
    }

    final dimensionScore = evaluatedWeight > 0 ? scoreWeighted / evaluatedWeight : null;
    final dimensionCoverage = applicableWeight > 0 ? (evaluatedWeight * 100) / applicableWeight : null;
    if (!excluded) {
      if (dimensionScore != null) {
        globalNumerator += dimensionScore * weight;
        globalDenominator += weight;
      }
      evaluatedCount += dEvaluated;
      unavailableCount += dUnavailable;
      notApplicableCount += dNotApplicable;
    }
    dimensions.add(
      DimensionResult(
        id: dimension.id,
        weight: weight,
        excluded: excluded,
        score: dimensionScore,
        coverage: dimensionCoverage,
        evaluatedCount: dEvaluated,
        unavailableCount: dUnavailable,
        notApplicableCount: dNotApplicable,
      ),
    );
  }

  final coverage = effectiveApplicable > 0 ? (effectiveEvaluated * 100) / effectiveApplicable : null;
  final computed = globalDenominator > 0 ? globalNumerator / globalDenominator : null;
  final reliability = effectiveEvaluated > 0 ? reliabilityNumerator / effectiveEvaluated : null;

  final ScoreStatus status;
  if (coverage == null) {
    status = ScoreStatus.unavailable;
  } else if (!reachesThreshold(coverage, publish) || computed == null) {
    status = ScoreStatus.insufficientCoverage;
  } else if (!reachesThreshold(coverage, partial)) {
    status = ScoreStatus.partial;
  } else {
    status = ScoreStatus.published;
  }
  final globalScore = status == ScoreStatus.published || status == ScoreStatus.partial ? computed : null;

  return ScoreResult(
    frameworkVersion: framework.version,
    platform: platform,
    weightsSource: platformWeights != null ? 'platform' : 'general',
    status: status,
    globalScore: globalScore,
    scoreLevel: globalScore != null ? scoreLevel(globalScore) : null,
    coverage: coverage,
    coverageLevel: coverage != null ? coverageLevel(coverage) : null,
    reliability: reliability,
    dimensions: dimensions,
    evaluatedCount: evaluatedCount,
    unavailableCount: unavailableCount,
    notApplicableCount: notApplicableCount,
  );
}
