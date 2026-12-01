import 'dart:math' as math;

import 'types.dart';

/// Coefficients conventionnels (docs/04-score.md). Ce ne sont pas des probabilités.
const Map<EvidenceSource, double> fixedCoefficients = {
  EvidenceSource.api: 1,
  EvidenceSource.export: 0.95,
  EvidenceSource.publicVerified: 0.9,
  EvidenceSource.screenshot: 0.8,
  EvidenceSource.manualEntry: 0.65,
};

const double ocrMin = 0.6;
const double ocrMax = 0.9;
const double aiQualitativeMin = 0.5;
const double aiQualitativeMax = 0.8;

double _clamp(double v, double min, double max) => math.min(max, math.max(min, v));

double evidenceCoefficient(EvidenceInput evidence) {
  switch (evidence.source) {
    case EvidenceSource.ocr:
      return _clamp(evidence.confidence ?? ocrMin, ocrMin, ocrMax);
    case EvidenceSource.aiQualitative:
      return _clamp(evidence.confidence ?? aiQualitativeMin, aiQualitativeMin, aiQualitativeMax);
    case EvidenceSource.api:
    case EvidenceSource.export:
    case EvidenceSource.publicVerified:
    case EvidenceSource.screenshot:
    case EvidenceSource.manualEntry:
      return fixedCoefficients[evidence.source]!;
  }
}

/// Minimum des preuves indispensables et du coefficient de méthode.
/// Si aucune preuve n'est indispensable, toutes comptent.
double? criterionReliability(CriterionInput input) {
  final indispensable = input.evidence.where((e) => e.indispensable).toList();
  final considered = indispensable.isNotEmpty ? indispensable : input.evidence;
  double? result;
  for (final e in considered) {
    final c = evidenceCoefficient(e);
    result = result == null ? c : math.min(result, c);
  }
  final m = input.methodCoefficient;
  if (m != null) result = result == null ? m : math.min(result, m);
  return result;
}
