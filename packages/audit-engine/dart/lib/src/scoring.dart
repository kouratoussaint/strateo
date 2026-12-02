import 'dart:convert';

import 'package:strateo_recommendation_engine/strateo_recommendation_engine.dart' as rec;
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import 'data.g.dart';
import 'types.dart';

class ScoringBand {
  const ScoringBand(this.when, this.score);
  final rec.Condition when;
  final double score;
}

class ScoringSpec {
  const ScoringSpec(this.criterion, this.basis, this.bands, this.notApplicablePlatforms, this.note);
  final String criterion;
  final String basis;
  final List<ScoringBand> bands;
  final List<String> notApplicablePlatforms;
  final String? note;
}

class Scope {
  const Scope(this.dimensions, this.criteria);
  final List<String> dimensions;
  final List<String> criteria;
}

class CoreScoring {
  const CoreScoring(this.version, this.frameworkVersion, this.scopes, this.specs);

  factory CoreScoring.fromJson(String json) {
    final d = jsonDecode(json) as Map<String, Object?>;
    List<String> strings(Object? o) => [for (final s in (o as List<Object?>? ?? const [])) s! as String];
    return CoreScoring(
      d['version']! as String,
      d['framework_version']! as String,
      {
        for (final e in (d['scopes']! as Map<String, Object?>).entries)
          e.key: Scope(
            strings((e.value! as Map<String, Object?>)['dimensions']),
            strings((e.value! as Map<String, Object?>)['criteria']),
          ),
      },
      [
        for (final raw in d['specs']! as List<Object?>)
          () {
            final s = raw! as Map<String, Object?>;
            final id = s['criterion']! as String;
            return ScoringSpec(
              id,
              s['basis']! as String,
              [
                for (final raw in s['bands']! as List<Object?>)
                  if (raw case final Map<String, Object?> b)
                    ScoringBand(rec.Condition.fromJson(b['when'], 'notation $id'), (b['score']! as num).toDouble()),
              ],
              strings(s['not_applicable_platforms']),
              s['note'] as String?,
            );
          }(),
      ],
    );
  }

  final String version;
  final String frameworkVersion;
  final Map<String, Scope> scopes;
  final List<ScoringSpec> specs;
}

final CoreScoring coreScoring = CoreScoring.fromJson(scoringJson);
const List<double> _qualitative = [0, 25, 50, 75, 100];

/// Critères du périmètre d'un type d'audit, dans l'ordre du référentiel.
List<String> scopeOf(sc.Framework framework, String type, [CoreScoring? scoring]) {
  final scope = (scoring ?? coreScoring).scopes[type];
  if (scope == null) throw AuditInputError('type d’audit inconnu : $type');
  return [
    for (final d in framework.dimensions)
      for (final c in d.criteria)
        if (scope.dimensions.contains(d.id) || scope.criteria.contains(c.id)) c.id,
  ];
}

/// Note chaque critère du périmètre (miroir de scoreCriteria en TypeScript).
List<CriterionEvaluation> scoreCriteria(
  sc.Framework framework, {
  required String type,
  required String? platform,
  required Map<String, rec.FactValue> facts,
  List<Assessment> assessments = const [],
  CoreScoring? scoring,
}) {
  final s = scoring ?? coreScoring;
  final scope = scopeOf(framework, type, s).toSet();
  final specs = {for (final x in s.specs) x.criterion: x};
  final methods = {
    for (final d in framework.dimensions)
      for (final c in d.criteria) c.id: c.method,
  };
  final byCriterion = <String, Assessment>{};
  for (final a in assessments) {
    final method = methods[a.criterionId];
    if (method == null) throw AuditInputError('critère inconnu : ${a.criterionId}');
    if (method == sc.CriterionMethod.algorithmic) {
      throw AuditInputError('${a.criterionId} est algorithmique : pas d’évaluation manuelle');
    }
    if (!_qualitative.contains(a.score)) {
      throw AuditInputError('${a.criterionId} : note hors de l’échelle 0/25/50/75/100');
    }
    if (byCriterion.containsKey(a.criterionId)) throw AuditInputError('${a.criterionId} : évaluation en double');
    if (a.ref.id.isEmpty) throw AuditInputError('évaluation sans preuve');
    byCriterion[a.criterionId] = a;
  }
  final out = <CriterionEvaluation>[];
  for (final d in framework.dimensions) {
    for (final c in d.criteria) {
      final spec = specs[c.id];
      CriterionEvaluation make(
        String status,
        double? score,
        String origin,
        String? basis,
        int? band,
        List<String> ev,
        List<rec.Reason> reasons,
        String? note, [
        List<String> missing = const [],
      ]) => CriterionEvaluation(
        criterionId: c.id,
        dimensionId: d.id,
        status: status,
        score: score,
        origin: origin,
        basis: basis,
        band: band,
        evidenceIds: ev,
        reasons: reasons,
        note: note,
        missing: missing,
      );
      if (!scope.contains(c.id) || (platform != null && (spec?.notApplicablePlatforms.contains(platform) ?? false))) {
        out.add(make('not_applicable', null, 'none', null, null, const [], const [], null));
        continue;
      }
      CriterionEvaluation? result;
      if (spec != null) {
        for (var i = 0; i < spec.bands.length && result == null; i++) {
          final band = spec.bands[i];
          final r = rec.evaluateCondition(band.when, facts: facts);
          if (r.ok && r.evidenceIds.isNotEmpty) {
            result = make('evaluated', band.score, 'core', spec.basis, i, r.evidenceIds, r.reasons, spec.note);
          }
        }
      }
      if (result != null) {
        out.add(result);
        continue;
      }
      final a = byCriterion[c.id];
      if (a != null) {
        out.add(make('evaluated', a.score, 'assessment', null, null, [a.ref.id], const [], a.note));
      } else {
        final missing = spec == null ? const <String>[] : missingFacts([for (final b in spec.bands) b.when], facts);
        out.add(make('unavailable', null, 'none', null, null, const [], const [], spec?.note, missing));
      }
    }
  }
  return out;
}

/// Faits cités par les conditions et absents des faits fournis, sans doublon, dans l'ordre de lecture.
List<String> missingFacts(List<rec.Condition> conditions, Map<String, Object?> facts) {
  final out = <String>[];
  void visit(rec.Condition c) {
    switch (c) {
      case rec.AllCondition(:final parts) || rec.AnyCondition(:final parts):
        parts.forEach(visit);
      case rec.NotCondition(:final inner):
        visit(inner);
      case rec.FactCondition(:final fact):
        if (!facts.containsKey(fact) && !out.contains(fact)) out.add(fact);
      case rec.ScoreCondition() || rec.StatusCondition():
        break;
    }
  }

  conditions.forEach(visit);
  return out;
}
