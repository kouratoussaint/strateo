import '../data/audits.dart';
import 'readable.dart';
import '../data/plans.dart';

const planTitle = 'Plan d’action sur 30 jours';
const planHorizonDays = 30;

String _cut(String s, int max) => s.length <= max ? s : s.substring(0, max);

/// Plan d'action (format de create_action_plan) construit à partir des recommandations retenues :
/// une tâche par recommandation, échéance selon la priorité (7/14/21/30 jours) à midi UTC (parité Web).
Map<String, Object?> planFromRecommendations({
  required String planId,
  required String workspaceId,
  required String auditId,
  required List<StoredRecommendation> recommendations,
  required Set<String> selected,
  required DateTime now,
  required String Function(String recommendationId) taskId,
  String Function(String criterionId)? criterionLabel,
}) {
  final tasks = <Map<String, Object?>>[];
  for (final r in recommendations.where((r) => selected.contains(r.id))) {
    final days = dueDays[r.priorityLevel] ?? 30;
    final d = now.toUtc().add(Duration(days: days));
    final due = DateTime.utc(d.year, d.month, d.day, 12);
    final description = [
      r.action,
      if (r.kpi != null) 'Indicateur de suivi : ${criterionLabel == null ? r.kpi : readableKpi(r.kpi, criterionLabel)}',
    ].where((s) => s.isNotEmpty).join('\n');
    tasks.add({
      'id': taskId(r.id),
      'recommendation_id': r.id,
      'title': _cut(r.observation, 300),
      'description': description.isEmpty ? null : _cut(description, 2000),
      'priority_level': r.priorityLevel,
      'due_at': due.toIso8601String(),
    });
  }
  return {
    'id': planId,
    'workspace_id': workspaceId,
    'audit_id': auditId,
    'title': planTitle,
    'horizon_days': planHorizonDays,
    'tasks': tasks,
  };
}
