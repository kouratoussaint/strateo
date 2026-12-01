// Types du moteur Stratéo Score. Miroir exact de packages/score-engine/ts/src/types.ts.

double _toDouble(Object? v) => (v as num).toDouble();

enum CriterionMethod {
  algorithmic('algorithmic'),
  hybrid('hybrid'),
  ai('ai');

  const CriterionMethod(this.wire);
  final String wire;
  static CriterionMethod fromWire(String s) => values.firstWhere((v) => v.wire == s);
}

class FrameworkCriterion {
  const FrameworkCriterion({required this.id, required this.label, required this.weight, required this.method});
  factory FrameworkCriterion.fromJson(Map<String, Object?> json) => FrameworkCriterion(
    id: json['id']! as String,
    label: json['label']! as String,
    weight: _toDouble(json['weight']),
    method: CriterionMethod.fromWire(json['method']! as String),
  );
  final String id;
  final String label;
  final double weight;
  final CriterionMethod method;
}

class FrameworkDimension {
  const FrameworkDimension({required this.id, required this.weight, required this.criteria});
  factory FrameworkDimension.fromJson(Map<String, Object?> json) => FrameworkDimension(
    id: json['id']! as String,
    weight: _toDouble(json['weight']),
    criteria: [
      for (final c in json['criteria']! as List<Object?>) FrameworkCriterion.fromJson(c! as Map<String, Object?>),
    ],
  );
  final String id;
  final double weight;
  final List<FrameworkCriterion> criteria;
}

class Framework {
  const Framework({
    required this.version,
    required this.dimensions,
    required this.platformWeights,
    required this.coverageMin,
  });
  factory Framework.fromJson(Map<String, Object?> json) {
    final pw = <String, Map<String, double>>{};
    (json['platform_weights']! as Map<String, Object?>).forEach((platform, weights) {
      pw[platform] = {for (final e in (weights! as Map<String, Object?>).entries) e.key: _toDouble(e.value)};
    });
    return Framework(
      version: json['version']! as String,
      dimensions: [
        for (final d in json['dimensions']! as List<Object?>) FrameworkDimension.fromJson(d! as Map<String, Object?>),
      ],
      platformWeights: pw,
      coverageMin: _toDouble(json['coverage_min']),
    );
  }
  final String version;
  final List<FrameworkDimension> dimensions;
  final Map<String, Map<String, double>> platformWeights;
  final double coverageMin;
}

/// evaluated = noté ; unavailable = N/D (reste au dénominateur) ; notApplicable = N/A (exclu).
enum CriterionStatus {
  evaluated('evaluated'),
  unavailable('unavailable'),
  notApplicable('not_applicable');

  const CriterionStatus(this.wire);
  final String wire;
  static CriterionStatus fromWire(String s) => values.firstWhere((v) => v.wire == s);
}

enum EvidenceSource {
  api('api'),
  export('export'),
  publicVerified('public_verified'),
  screenshot('screenshot'),
  manualEntry('manual_entry'),
  ocr('ocr'),
  aiQualitative('ai_qualitative');

  const EvidenceSource(this.wire);
  final String wire;
  static EvidenceSource fromWire(String s) => values.firstWhere((v) => v.wire == s);
}

class EvidenceInput {
  const EvidenceInput({required this.id, required this.source, this.confidence, this.indispensable = true});
  factory EvidenceInput.fromJson(Map<String, Object?> json) => EvidenceInput(
    id: json['id']! as String,
    source: EvidenceSource.fromWire(json['source']! as String),
    confidence: json['confidence'] == null ? null : _toDouble(json['confidence']),
    indispensable: json['indispensable'] as bool? ?? true,
  );
  final String id;
  final EvidenceSource source;

  /// Confiance 0–1 (OCR, IA), bornée par les coefficients conventionnels.
  final double? confidence;

  /// Les preuves non indispensables n'entrent pas dans le minimum.
  final bool indispensable;
}

class CriterionInput {
  const CriterionInput({
    required this.criterionId,
    required this.status,
    required this.score,
    this.evidence = const [],
    this.methodCoefficient,
  });
  factory CriterionInput.fromJson(Map<String, Object?> json) => CriterionInput(
    criterionId: json['criterionId']! as String,
    status: CriterionStatus.fromWire(json['status']! as String),
    score: json['score'] == null ? null : _toDouble(json['score']),
    evidence: [
      for (final e in (json['evidence'] as List<Object?>? ?? const []))
        EvidenceInput.fromJson(e! as Map<String, Object?>),
    ],
    methodCoefficient: json['methodCoefficient'] == null ? null : _toDouble(json['methodCoefficient']),
  );
  final String criterionId;
  final CriterionStatus status;
  final double? score;
  final List<EvidenceInput> evidence;
  final double? methodCoefficient;
}

enum ScoreStatus {
  published('published'),
  partial('partial'),
  insufficientCoverage('insufficient_coverage'),
  unavailable('unavailable');

  const ScoreStatus(this.wire);
  final String wire;
}

enum ScoreLevel {
  excellent('excellent'),
  veryGood('very_good'),
  good('good'),
  needsImprovement('needs_improvement'),
  insufficient('insufficient');

  const ScoreLevel(this.wire);
  final String wire;
}

enum CoverageLevel {
  insufficient('insufficient'),
  partial('partial'),
  acceptable('acceptable'),
  high('high'),
  veryComplete('very_complete');

  const CoverageLevel(this.wire);
  final String wire;
}

class DimensionResult {
  const DimensionResult({
    required this.id,
    required this.weight,
    required this.excluded,
    required this.score,
    required this.coverage,
    required this.evaluatedCount,
    required this.unavailableCount,
    required this.notApplicableCount,
  });
  final String id;
  final double weight;
  final bool excluded;
  final double? score;
  final double? coverage;
  final int evaluatedCount;
  final int unavailableCount;
  final int notApplicableCount;
}

class ScoreResult {
  const ScoreResult({
    required this.frameworkVersion,
    required this.platform,
    required this.weightsSource,
    required this.status,
    required this.globalScore,
    required this.scoreLevel,
    required this.coverage,
    required this.coverageLevel,
    required this.reliability,
    required this.dimensions,
    required this.evaluatedCount,
    required this.unavailableCount,
    required this.notApplicableCount,
  });
  final String frameworkVersion;
  final String? platform;

  /// "platform" ou "general".
  final String weightsSource;
  final ScoreStatus status;

  /// Score global non arrondi ; null s'il n'est pas publiable.
  final double? globalScore;
  final ScoreLevel? scoreLevel;
  final double? coverage;
  final CoverageLevel? coverageLevel;

  /// Fiabilité indicative 0–1 (coefficients conventionnels, pas une probabilité).
  final double? reliability;
  final List<DimensionResult> dimensions;
  final int evaluatedCount;
  final int unavailableCount;
  final int notApplicableCount;
}

enum ScoreErrorCode {
  unknownCriterion('UNKNOWN_CRITERION'),
  duplicateCriterion('DUPLICATE_CRITERION'),
  scoreRequired('SCORE_REQUIRED'),
  scoreOutOfRange('SCORE_OUT_OF_RANGE'),
  scoreMustBeNull('SCORE_MUST_BE_NULL'),
  evidenceRequired('EVIDENCE_REQUIRED'),
  invalidConfidence('INVALID_CONFIDENCE'),
  invalidMethodCoefficient('INVALID_METHOD_COEFFICIENT'),
  unknownPlatform('UNKNOWN_PLATFORM');

  const ScoreErrorCode(this.wire);
  final String wire;
}

class ScoreInputIssue {
  const ScoreInputIssue(this.code, this.criterionId, this.message);
  final ScoreErrorCode code;
  final String? criterionId;
  final String message;
}

class ScoreInputError implements Exception {
  ScoreInputError(this.issues);
  final List<ScoreInputIssue> issues;
  @override
  String toString() => 'Entrées de score invalides : ${issues.map((i) => i.code.wire).join(', ')}';
}

class AuditSnapshot {
  const AuditSnapshot({
    required this.platform,
    required this.frameworkVersion,
    required this.mode,
    required this.periodStart,
    required this.periodEnd,
    required this.inputs,
  });
  final String? platform;
  final String frameworkVersion;

  /// Mode d'audit (ex. "core", "ai") — « même méthode ».
  final String mode;

  /// Dates AAAA-MM-JJ.
  final String periodStart;
  final String periodEnd;
  final List<CriterionInput> inputs;
}

enum ComparabilityIssue {
  platformMismatch('PLATFORM_MISMATCH'),
  frameworkVersionMismatch('FRAMEWORK_VERSION_MISMATCH'),
  modeMismatch('MODE_MISMATCH'),
  periodDurationMismatch('PERIOD_DURATION_MISMATCH'),
  invalidPeriod('INVALID_PERIOD'),
  noCommonCriteria('NO_COMMON_CRITERIA');

  const ComparabilityIssue(this.wire);
  final String wire;
}

class ComparisonResult {
  const ComparisonResult({
    required this.comparable,
    required this.issues,
    required this.commonCriteria,
    required this.recomputedOnIntersection,
    required this.previous,
    required this.current,
    required this.delta,
  });
  final bool comparable;
  final List<ComparabilityIssue> issues;
  final List<String> commonCriteria;
  final bool recomputedOnIntersection;
  final ScoreResult? previous;
  final ScoreResult? current;
  final double? delta;
}
