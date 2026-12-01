import 'dart:math' as math;

import 'compute.dart';
import 'levels.dart';
import 'types.dart';

const double defaultDurationTolerance = 0.1;
const int _dayMs = 86400000;
final RegExp _dateRe = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$');

int? _parseDate(String value) {
  final m = _dateRe.firstMatch(value);
  if (m == null) return null;
  final y = int.parse(m.group(1)!);
  final mo = int.parse(m.group(2)!);
  final d = int.parse(m.group(3)!);
  final t = DateTime.utc(y, mo, d);
  if (t.year != y || t.month != mo || t.day != d) return null;
  return t.millisecondsSinceEpoch;
}

/// Durée inclusive en jours d'une période AAAA-MM-JJ, ou null si invalide.
double? periodDays(String start, String end) {
  final s = _parseDate(start);
  final e = _parseDate(end);
  if (s == null || e == null || e < s) return null;
  return (e - s) / _dayMs + 1;
}

/// Compare deux audits seulement s'ils sont comparables et recalcule sur l'intersection
/// des critères évalués ; les critères écartés deviennent N/D (jamais N/A).
ComparisonResult compareAudits(
  Framework framework,
  AuditSnapshot previous,
  AuditSnapshot current, {
  double durationTolerance = defaultDurationTolerance,
}) {
  final issues = <ComparabilityIssue>[];
  if (previous.platform != current.platform) issues.add(ComparabilityIssue.platformMismatch);
  if (previous.frameworkVersion != current.frameworkVersion || current.frameworkVersion != framework.version) {
    issues.add(ComparabilityIssue.frameworkVersionMismatch);
  }
  if (previous.mode != current.mode) issues.add(ComparabilityIssue.modeMismatch);

  final d1 = periodDays(previous.periodStart, previous.periodEnd);
  final d2 = periodDays(current.periodStart, current.periodEnd);
  if (d1 == null || d2 == null) {
    issues.add(ComparabilityIssue.invalidPeriod);
  } else if ((d1 - d2).abs() / math.max(d1, d2) > durationTolerance + thresholdEpsilon) {
    issues.add(ComparabilityIssue.periodDurationMismatch);
  }

  ComparisonResult notComparable(List<ComparabilityIssue> list) => ComparisonResult(
    comparable: false,
    issues: list,
    commonCriteria: const [],
    recomputedOnIntersection: false,
    previous: null,
    current: null,
    delta: null,
  );
  if (issues.isNotEmpty) return notComparable(issues);

  final prevById = {for (final i in previous.inputs) i.criterionId: i};
  final curById = {for (final i in current.inputs) i.criterionId: i};
  final common = <String>[];
  var recomputed = false;
  final prevRestricted = <CriterionInput>[];
  final curRestricted = <CriterionInput>[];

  for (final dimension in framework.dimensions) {
    for (final criterion in dimension.criteria) {
      final p = prevById[criterion.id];
      final c = curById[criterion.id];
      final pEval = p?.status == CriterionStatus.evaluated;
      final cEval = c?.status == CriterionStatus.evaluated;
      if (pEval && cEval && p != null && c != null) {
        common.add(criterion.id);
        prevRestricted.add(p);
        curRestricted.add(c);
        continue;
      }
      if (pEval != cEval) recomputed = true;
      final bothNa = p?.status == CriterionStatus.notApplicable && c?.status == CriterionStatus.notApplicable;
      final status = bothNa ? CriterionStatus.notApplicable : CriterionStatus.unavailable;
      prevRestricted.add(CriterionInput(criterionId: criterion.id, status: status, score: null));
      curRestricted.add(CriterionInput(criterionId: criterion.id, status: status, score: null));
    }
  }

  if (common.isEmpty) return notComparable(const [ComparabilityIssue.noCommonCriteria]);

  final prevResult = computeScore(framework, prevRestricted, platform: current.platform);
  final curResult = computeScore(framework, curRestricted, platform: current.platform);
  final p = prevResult.globalScore;
  final c = curResult.globalScore;
  return ComparisonResult(
    comparable: true,
    issues: const [],
    commonCriteria: common,
    recomputedOnIntersection: recomputed,
    previous: prevResult,
    current: curResult,
    delta: p != null && c != null ? c - p : null,
  );
}
