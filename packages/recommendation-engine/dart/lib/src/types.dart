/// Types du moteur de recommandations. Miroir de packages/recommendation-engine/ts/src/types.ts.
library;

class RecommendationInputError implements Exception {
  RecommendationInputError(this.message);
  final String message;
  @override
  String toString() => 'RecommendationInputError: $message';
}

Never fail(String message) => throw RecommendationInputError(message);

const List<String> numericOps = ['lt', 'lte', 'gt', 'gte', 'eq', 'neq'];
const List<String> factOps = [...numericOps, 'is_true', 'is_false', 'present', 'absent'];
const List<String> statuses = ['evaluated', 'unavailable', 'not_applicable'];

sealed class Condition {
  const Condition();

  factory Condition.fromJson(Object? json, String ruleId) {
    if (json is! Map<String, Object?>) fail('$ruleId : condition invalide');
    if (json.containsKey('all') || json.containsKey('any')) {
      final list = json['all'] ?? json['any'];
      if (list is! List<Object?> || list.length < 2) fail('$ruleId : all/any exige au moins deux conditions');
      final parts = [for (final x in list) Condition.fromJson(x, ruleId)];
      return json.containsKey('all') ? AllCondition(parts) : AnyCondition(parts);
    }
    if (json.containsKey('not')) return NotCondition(Condition.fromJson(json['not'], ruleId));
    if (json.containsKey('criterion')) {
      final criterion = json['criterion'];
      if (criterion is! String) fail('$ruleId : critère invalide');
      if (json.containsKey('status')) {
        final status = json['status'];
        if (!statuses.contains(status)) fail('$ruleId : statut invalide');
        return StatusCondition(criterion, status! as String);
      }
      final op = json['op'];
      final value = json['value'];
      if (!numericOps.contains(op) || value is! num) fail('$ruleId : comparaison de note invalide');
      return ScoreCondition(criterion, op! as String, value.toDouble());
    }
    if (json.containsKey('fact')) {
      final fact = json['fact'];
      final op = json['op'];
      if (fact is! String || !factOps.contains(op)) fail('$ruleId : condition de fait invalide');
      final value = json['value'];
      if (numericOps.contains(op) != (value is num)) fail('$ruleId : valeur de fait invalide');
      return FactCondition(fact, op! as String, (value as num?)?.toDouble());
    }
    fail('$ruleId : condition inconnue');
  }
}

class AllCondition extends Condition {
  const AllCondition(this.parts);
  final List<Condition> parts;
}

class AnyCondition extends Condition {
  const AnyCondition(this.parts);
  final List<Condition> parts;
}

class NotCondition extends Condition {
  const NotCondition(this.inner);
  final Condition inner;
}

class ScoreCondition extends Condition {
  const ScoreCondition(this.criterion, this.op, this.value);
  final String criterion;
  final String op;
  final double value;
}

class StatusCondition extends Condition {
  const StatusCondition(this.criterion, this.status);
  final String criterion;
  final String status;
}

class FactCondition extends Condition {
  const FactCondition(this.fact, this.op, this.value);
  final String fact;
  final String op;
  final double? value;
}

class PriorityInputs {
  const PriorityInputs(this.impact, this.urgency, this.ease, this.affordability);
  final int impact;
  final int urgency;
  final int ease;
  final int affordability;
}

class Rule {
  const Rule({
    required this.id,
    required this.criterionId,
    required this.title,
    required this.action,
    required this.when,
    required this.basis,
    required this.requiresEvidence,
    required this.priority,
    required this.effort,
    required this.costFcfa,
    required this.kpi,
    this.platforms,
    this.sectors,
    this.excludeSectors,
    this.override,
    this.example,
  });

  final String id;
  final String criterionId;
  final String title;
  final String action;
  final Condition when;
  final String basis;
  final bool requiresEvidence;
  final PriorityInputs priority;
  final String effort;
  final int? costFcfa;
  final String kpi;
  final List<String>? platforms;
  final List<String>? sectors;
  final List<String>? excludeSectors;
  final String? override;
  final String? example;
}

class RuleSet {
  const RuleSet(this.version, this.frameworkVersion, this.rules);
  final String version;
  final String frameworkVersion;
  final List<Rule> rules;
}

class FactDefinition {
  const FactDefinition(this.key, this.type, this.unit, this.source, this.description, this.criteria);
  final String key;
  final String type;
  final String unit;
  final String source;
  final String description;
  final List<String> criteria;
}

class FrameworkCriterionInfo {
  const FrameworkCriterionInfo(this.id, this.label);
  final String id;
  final String label;
}

class FrameworkDimensionInfo {
  const FrameworkDimensionInfo(this.id, this.weight, this.criteria);
  final String id;
  final double weight;
  final List<FrameworkCriterionInfo> criteria;
}

/// Sous-ensemble du référentiel nécessaire (frameworks/reference.json).
class FrameworkInfo {
  const FrameworkInfo(this.version, this.dimensions, this.platformWeights);

  factory FrameworkInfo.fromJson(Map<String, Object?> json) {
    final dimensions = <FrameworkDimensionInfo>[];
    for (final raw in json['dimensions']! as List<Object?>) {
      final d = raw! as Map<String, Object?>;
      final criteria = <FrameworkCriterionInfo>[];
      for (final rc in d['criteria']! as List<Object?>) {
        final c = rc! as Map<String, Object?>;
        criteria.add(FrameworkCriterionInfo(c['id']! as String, c['label']! as String));
      }
      dimensions.add(FrameworkDimensionInfo(d['id']! as String, (d['weight']! as num).toDouble(), criteria));
    }
    final weights = <String, Map<String, double>>{};
    for (final e in (json['platform_weights']! as Map<String, Object?>).entries) {
      weights[e.key] = {
        for (final w in (e.value! as Map<String, Object?>).entries) w.key: (w.value! as num).toDouble(),
      };
    }
    return FrameworkInfo(json['version']! as String, dimensions, weights);
  }

  final String version;
  final List<FrameworkDimensionInfo> dimensions;
  final Map<String, Map<String, double>> platformWeights;
}

class CriterionState {
  const CriterionState({required this.status, required this.score, this.evidenceIds = const []});

  factory CriterionState.fromJson(Map<String, Object?> json) => CriterionState(
    status: json['status']! as String,
    score: (json['score'] as num?)?.toDouble(),
    evidenceIds: [for (final e in (json['evidenceIds'] as List<Object?>? ?? const [])) e! as String],
  );

  final String status;
  final double? score;
  final List<String> evidenceIds;
}

class FactValue {
  /// [value] : bool ou nombre (les entiers sont convertis en double).
  FactValue(Object value, {this.evidenceIds = const []}) : value = value is int ? value.toDouble() : value;

  factory FactValue.fromJson(Map<String, Object?> json) {
    final v = json['value'];
    return FactValue(
      v!,
      evidenceIds: [for (final e in (json['evidenceIds'] as List<Object?>? ?? const [])) e! as String],
    );
  }

  final Object value;
  final List<String> evidenceIds;
}

class RecommendationInput {
  const RecommendationInput({
    required this.framework,
    this.platform,
    this.sector,
    this.criteria = const {},
    this.facts = const {},
  });

  final FrameworkInfo framework;
  final String? platform;
  final String? sector;

  /// Critères évalués ou tentés par l'audit ; un critère absent est hors périmètre.
  final Map<String, CriterionState> criteria;
  final Map<String, FactValue> facts;
}

class Reason {
  const Reason(this.kind, this.subject, this.label, this.op, this.threshold, this.actual, this.unit);
  final String kind;
  final String subject;
  final String label;
  final String op;

  /// double, String ou null.
  final Object? threshold;

  /// double, bool, String ou null.
  final Object? actual;
  final String unit;
}

class Recommendation {
  const Recommendation({
    required this.ruleId,
    required this.criterionId,
    required this.dimensionId,
    required this.title,
    required this.action,
    required this.kpi,
    required this.example,
    required this.basis,
    required this.evidenceIds,
    required this.impact,
    required this.urgency,
    required this.ease,
    required this.affordability,
    required this.priority,
    required this.priorityLevel,
    required this.override,
    required this.effort,
    required this.costFcfa,
    required this.reasons,
  });

  final String ruleId;
  final String criterionId;
  final String dimensionId;
  final String title;
  final String action;
  final String kpi;
  final String? example;
  final String basis;
  final List<String> evidenceIds;
  final int impact;
  final int urgency;
  final int ease;
  final int affordability;
  final double priority;
  final String priorityLevel;
  final String? override;
  final String effort;
  final int? costFcfa;
  final List<Reason> reasons;
}

class SuppressedRule {
  const SuppressedRule(this.ruleId, this.reason);
  final String ruleId;
  final String reason;
}

class RecommendationResult {
  const RecommendationResult(this.rulesVersion, this.recommendations, this.suppressed);
  final String rulesVersion;
  final List<Recommendation> recommendations;
  final List<SuppressedRule> suppressed;
}
