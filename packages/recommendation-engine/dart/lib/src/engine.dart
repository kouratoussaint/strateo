import 'dart:convert';

import 'data.g.dart';
import 'types.dart';

const double thresholdEpsilon = 1e-9;

List<String>? _strings(Object? o) => o == null ? null : [for (final s in o as List<Object?>) s! as String];

/// Charge et vérifie un jeu de règles (JSON). Une règle mal formée est rejetée, jamais ignorée.
RuleSet loadRules(String json) {
  final data = jsonDecode(json);
  if (data is! Map<String, Object?> || data['rules'] is! List<Object?>) fail('jeu de règles invalide');
  final ids = <String>{};
  final rules = <Rule>[];
  for (final raw in data['rules']! as List<Object?>) {
    final r = raw! as Map<String, Object?>;
    final id = r['id'] as String? ?? '';
    if (!RegExp(r'^REC_\d{3}$').hasMatch(id) || !ids.add(id)) fail('identifiant de règle invalide ou en double : $id');
    final p = r['priority'];
    if (p is! Map<String, Object?>) fail('$id : priorité invalide');
    int input(String k) {
      final v = p[k];
      if (v is! int || v < 0 || v > 100) fail('$id : entrée de priorité $k invalide');
      return v;
    }

    rules.add(
      Rule(
        id: id,
        criterionId: r['criterion_id']! as String,
        title: r['title']! as String,
        action: r['action']! as String,
        when: Condition.fromJson(r['when'], id),
        basis: r['basis']! as String,
        requiresEvidence: r['requires_evidence']! as bool,
        priority: PriorityInputs(input('impact'), input('urgency'), input('ease'), input('affordability')),
        effort: r['effort']! as String,
        costFcfa: r['cost_fcfa'] as int?,
        kpi: r['kpi']! as String,
        platforms: _strings(r['platforms']),
        sectors: _strings(r['sectors']),
        excludeSectors: _strings(r['exclude_sectors']),
        override: r['override'] as String?,
        example: r['example'] as String?,
      ),
    );
  }
  return RuleSet(data['version']! as String, data['framework_version']! as String, rules);
}

Map<String, FactDefinition> loadFacts(String json) {
  final data = jsonDecode(json) as Map<String, Object?>;
  final out = <String, FactDefinition>{};
  for (final raw in data['facts']! as List<Object?>) {
    final f = raw! as Map<String, Object?>;
    final key = f['key']! as String;
    out[key] = FactDefinition(
      key,
      f['type']! as String,
      f['unit']! as String,
      f['source']! as String,
      f['description']! as String,
      _strings(f['criteria'])!,
    );
  }
  return out;
}

final RuleSet defaultRules = loadRules(rulesJson);
final Map<String, FactDefinition> factCatalog = loadFacts(factsJson);

/// Priorité = 0,4 impact + 0,3 urgence + 0,2 facilité + 0,1 accessibilité financière (04-score.md).
double priorityScore(PriorityInputs p) => 0.4 * p.impact + 0.3 * p.urgency + 0.2 * p.ease + 0.1 * p.affordability;

String priorityLevel(double priority) {
  if (priority >= 80 - thresholdEpsilon) return 'very_high';
  if (priority >= 60 - thresholdEpsilon) return 'high';
  if (priority >= 40 - thresholdEpsilon) return 'medium';
  return 'low';
}

bool _compare(double actual, String op, double threshold) => switch (op) {
  'lt' => actual < threshold - thresholdEpsilon,
  'lte' => actual <= threshold + thresholdEpsilon,
  'gt' => actual > threshold + thresholdEpsilon,
  'gte' => actual >= threshold - thresholdEpsilon,
  'eq' => (actual - threshold).abs() <= thresholdEpsilon,
  _ => (actual - threshold).abs() > thresholdEpsilon,
};

class _Context {
  const _Context(this.criteria, this.facts, this.labels, this.catalog);
  final Map<String, CriterionState> criteria;
  final Map<String, FactValue> facts;
  final Map<String, String> labels;
  final Map<String, FactDefinition> catalog;
}

class _Outcome {
  const _Outcome(this.ok, this.reasons, this.evidence);
  final bool ok;
  final List<Reason> reasons;
  final List<String> evidence;
}

const _Outcome _false = _Outcome(false, [], []);

_Outcome _evaluate(Condition c, _Context ctx) {
  switch (c) {
    case AllCondition(:final parts) || AnyCondition(:final parts):
      final outcomes = [for (final p in parts) _evaluate(p, ctx)];
      final ok = c is AllCondition ? outcomes.every((o) => o.ok) : outcomes.any((o) => o.ok);
      if (!ok) return _false;
      final kept = outcomes.where((o) => o.ok);
      return _Outcome(true, [for (final o in kept) ...o.reasons], [for (final o in kept) ...o.evidence]);
    case NotCondition(:final inner):
      return _Outcome(!_evaluate(inner, ctx).ok, const [], const []);
    case StatusCondition(:final criterion, :final status):
      final state = ctx.criteria[criterion];
      final actual = state?.status;
      if (actual != status) return _false;
      return _Outcome(
        true,
        [Reason('criterion_status', criterion, ctx.labels[criterion] ?? criterion, 'is', status, actual, 'none')],
        [...?state?.evidenceIds],
      );
    case ScoreCondition(:final criterion, :final op, :final value):
      final state = ctx.criteria[criterion];
      final score = state?.score;
      if (state == null || state.status != 'evaluated' || score == null || !_compare(score, op, value)) return _false;
      return _Outcome(
        true,
        [Reason('criterion_score', criterion, ctx.labels[criterion] ?? criterion, op, value, score, 'score')],
        [...state.evidenceIds],
      );
    case FactCondition(:final fact, :final op, :final value):
      final def = ctx.catalog[fact];
      final fv = ctx.facts[fact];
      final ok = switch (op) {
        'absent' => fv == null,
        'present' => fv != null,
        'is_true' => fv != null && fv.value == true,
        'is_false' => fv != null && fv.value == false,
        _ => fv != null && fv.value is double && _compare(fv.value as double, op, value!),
      };
      if (!ok) return _false;
      return _Outcome(
        true,
        [Reason('fact', fact, def?.description ?? fact, op, value, fv?.value, def?.unit ?? 'none')],
        [...?fv?.evidenceIds],
      );
  }
}

class ConditionOutcome {
  const ConditionOutcome(this.ok, this.reasons, this.evidenceIds);
  final bool ok;
  final List<Reason> reasons;

  /// Preuves des feuilles satisfaites, sans doublon, dans l'ordre d'évaluation.
  final List<String> evidenceIds;
}

/// Évalue une condition (même grammaire que les règles) sur des critères et des faits.
ConditionOutcome evaluateCondition(
  Condition condition, {
  Map<String, CriterionState> criteria = const {},
  Map<String, FactValue> facts = const {},
  Map<String, String> labels = const {},
  Map<String, FactDefinition>? catalog,
}) {
  final o = _evaluate(condition, _Context(criteria, facts, labels, catalog ?? factCatalog));
  return ConditionOutcome(o.ok, o.reasons, <String>{...o.evidence}.toList());
}

void _checkInput(RecommendationInput input, Set<String> criterionIds, Map<String, FactDefinition> catalog) {
  for (final e in input.criteria.entries) {
    final s = e.value;
    if (!criterionIds.contains(e.key)) fail('critère inconnu : ${e.key}');
    if (!statuses.contains(s.status)) fail('${e.key} : statut invalide');
    final score = s.score;
    if (s.status == 'evaluated') {
      if (score == null || !score.isFinite || score < 0 || score > 100) fail('${e.key} : note hors de 0–100');
    } else if (score != null) {
      fail('${e.key} : une note N/D ou N/A doit être nulle');
    }
  }
  for (final e in input.facts.entries) {
    final def = catalog[e.key];
    if (def == null) fail('fait inconnu : ${e.key}');
    final v = e.value.value;
    final ok = def.type == 'boolean' ? v is bool : v is double && v.isFinite;
    if (!ok) fail('${e.key} : valeur de type ${def.type} attendue');
  }
}

const Map<String, int> _overrideRank = {'confidentiality': 0, 'critical': 1};

/// Applique les règles (miroir de evaluateRules en TypeScript).
RecommendationResult evaluateRules(RecommendationInput input, {RuleSet? rules, Map<String, FactDefinition>? catalog}) {
  final ruleSet = rules ?? defaultRules;
  final facts = catalog ?? factCatalog;
  final dimensionOf = <String, String>{};
  final labels = <String, String>{};
  for (final d in input.framework.dimensions) {
    for (final c in d.criteria) {
      dimensionOf[c.id] = d.id;
      labels[c.id] = c.label;
    }
  }
  _checkInput(input, dimensionOf.keys.toSet(), facts);
  final platform = input.platform;
  final sector = input.sector;
  final weights = platform == null ? null : input.framework.platformWeights[platform];
  if (platform != null && weights == null) fail('plateforme inconnue : $platform');
  double dimensionWeight(String id) => weights?[id] ?? input.framework.dimensions.firstWhere((d) => d.id == id).weight;
  final ctx = _Context(input.criteria, input.facts, labels, facts);

  final recommendations = <Recommendation>[];
  final suppressed = <SuppressedRule>[];
  for (final rule in ruleSet.rules) {
    final dimensionId = dimensionOf[rule.criterionId];
    if (dimensionId == null) fail('${rule.id} : critère inconnu ${rule.criterionId}');
    if (dimensionWeight(dimensionId) == 0) continue;
    if (platform != null && rule.platforms != null && !rule.platforms!.contains(platform)) continue;
    if (sector != null && sector != 'general' && rule.sectors != null && !rule.sectors!.contains(sector)) continue;
    if (sector != null && (rule.excludeSectors?.contains(sector) ?? false)) continue;
    if (input.criteria[rule.criterionId]?.status == 'not_applicable') continue;
    final outcome = _evaluate(rule.when, ctx);
    if (!outcome.ok) continue;
    final evidenceIds = <String>{...outcome.evidence}.toList();
    if (rule.requiresEvidence && evidenceIds.isEmpty) {
      suppressed.add(SuppressedRule(rule.id, 'no_evidence'));
      continue;
    }
    final priority = priorityScore(rule.priority);
    recommendations.add(
      Recommendation(
        ruleId: rule.id,
        criterionId: rule.criterionId,
        dimensionId: dimensionId,
        title: rule.title,
        action: rule.action,
        kpi: rule.kpi,
        example: rule.example,
        basis: rule.basis,
        evidenceIds: evidenceIds,
        impact: rule.priority.impact,
        urgency: rule.priority.urgency,
        ease: rule.priority.ease,
        affordability: rule.priority.affordability,
        priority: priority,
        priorityLevel: rule.override == null ? priorityLevel(priority) : 'very_high',
        override: rule.override,
        effort: rule.effort,
        costFcfa: rule.costFcfa,
        reasons: outcome.reasons,
      ),
    );
  }
  recommendations.sort((a, b) {
    final ra = a.override == null ? 2 : _overrideRank[a.override]!;
    final rb = b.override == null ? 2 : _overrideRank[b.override]!;
    if (ra != rb) return ra - rb;
    if (a.priority != b.priority) return b.priority > a.priority ? 1 : -1;
    return a.ruleId.compareTo(b.ruleId);
  });
  return RecommendationResult(ruleSet.version, recommendations, suppressed);
}
