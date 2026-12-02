import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import '../offline/read_cache.dart';

import 'profiles.dart';

/// États d'une tâche (contrainte de la table action_tasks).
const taskStatuses = ['todo', 'in_progress', 'done', 'cancelled'];

class ActionTask {
  const ActionTask({
    required this.id,
    required this.title,
    required this.status,
    this.recommendationId,
    this.description,
    this.priorityLevel,
    this.dueAt,
    this.completedAt,
    this.version = 1,
  });

  final String id;
  final String? recommendationId;
  final String title;
  final String? description;
  final String status;
  final String? priorityLevel;
  final String? dueAt;
  final String? completedAt;

  /// Version de la ligne (incrémentée par le serveur à chaque modification) : détection des conflits (ADR-0032).
  final int version;

  ActionTask withStatus(String value, {int? version}) => ActionTask(
    id: id,
    recommendationId: recommendationId,
    title: title,
    description: description,
    status: value,
    priorityLevel: priorityLevel,
    dueAt: dueAt,
    completedAt: value == 'done' ? completedAt : null,
    version: version ?? this.version,
  );
}

class ActionPlan {
  const ActionPlan({
    required this.id,
    required this.workspaceId,
    required this.title,
    required this.horizonDays,
    required this.tasks,
    this.auditId,
  });

  final String id;
  final String workspaceId;
  final String? auditId;
  final String title;
  final int horizonDays;
  final List<ActionTask> tasks;
}

/// Tâche ouverte d'un plan, avec son espace et l'audit du plan (accueil, ADR-0042).
class OpenTask {
  const OpenTask({
    required this.id,
    required this.title,
    required this.status,
    required this.workspaceId,
    required this.workspaceName,
    this.priorityLevel,
    this.dueAt,
    this.auditId,
  });

  final String id;
  final String title;

  /// todo ou in_progress.
  final String status;
  final String? priorityLevel;
  final String? dueAt;
  final String workspaceId;
  final String workspaceName;
  final String? auditId;
}

/// Tâches ouvertes lues pour l'accueil (les plus proches de leur échéance).
const openTasksMax = 20;

Map<String, Object?>? _one(Object? v) => switch (v) {
  final Map<String, Object?> m => m,
  final List<Object?> l when l.isNotEmpty => l.first as Map<String, Object?>?,
  _ => null,
};

/// Ligne lue (espace et plan imbriqués) ; null pour un espace archivé (écarté de l'accueil).
OpenTask? openTaskFromRow(Map<String, Object?> t) {
  final w = _one(t['workspaces']);
  if (w == null || w['status'] == 'archived') return null;
  return OpenTask(
    id: t['id']! as String,
    title: t['title']! as String,
    status: t['status']! as String,
    priorityLevel: t['priority_level'] as String?,
    dueAt: t['due_at'] as String?,
    workspaceId: t['workspace_id']! as String,
    workspaceName: w['name']! as String,
    auditId: _one(t['action_plans'])?['audit_id'] as String?,
  );
}

// Mois en toutes lettres, comme les autres dates de l'application Android.
const _months = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

String _day(DateTime d) => '${d.day} ${_months[d.month - 1]} ${d.year}';

/// Échéance d'une tâche (parité Web) comparée au jour UTC de [now] : « En retard » seulement à partir du lendemain ;
/// les échéances sont fixées à midi UTC (ADR-0023).
String dueLabel(String? dueAt, DateTime now) {
  if (dueAt == null) return 'Sans échéance';
  final due = DateTime.parse(dueAt).toUtc();
  final day = due.toIso8601String().substring(0, 10);
  final today = now.toUtc().toIso8601String().substring(0, 10);
  if (day.compareTo(today) < 0) return 'En retard : échéance du ${_day(due)}';
  if (day == today) return 'Échéance aujourd’hui';
  return 'Échéance le ${_day(due)}';
}

abstract interface class PlanRepository {
  /// Tâches à faire ou en cours des espaces actifs, échéance la plus proche d'abord, [openTasksMax] au plus.
  Future<List<OpenTask>> openTasks();

  /// Création atomique et idempotente (fonction SQL create_action_plan, ADR-0023). Charge utile au format SQL.
  Future<String> create(Map<String, Object?> plan);

  /// Plan le plus récent créé à partir d'un audit, ou null.
  Future<ActionPlan?> forAudit(String auditId);

  /// Nouvel état d'une tâche, seulement si elle est encore à la version lue ; sinon erreur « conflict » (modifiée
  /// ailleurs entre-temps). Renvoie la nouvelle version.
  Future<int> setTaskStatus(String workspaceId, String taskId, String status, int expectedVersion);
}

/// Progression réelle : tâches terminées parmi les tâches non abandonnées (jamais de valeur inventée).
({int done, int total}) planProgress(List<ActionTask> tasks) {
  final active = tasks.where((t) => t.status != 'cancelled');
  return (done: active.where((t) => t.status == 'done').length, total: active.length);
}

const _order = {'very_high': 0, 'high': 1, 'medium': 2, 'low': 3};

/// Tri : échéance la plus proche d'abord, puis priorité ; sans échéance en dernier.
List<ActionTask> sortTasks(List<ActionTask> tasks) => [...tasks]
  ..sort((a, b) {
    final byDue = (a.dueAt ?? '9999').compareTo(b.dueAt ?? '9999');
    return byDue != 0 ? byDue : (_order[a.priorityLevel] ?? 9).compareTo(_order[b.priorityLevel] ?? 9);
  });

/// Délai par niveau de priorité dans un plan de 30 jours (jours après la création).
const dueDays = {'very_high': 7, 'high': 14, 'medium': 21, 'low': 30};

ActionPlan actionPlanFromRow(Map<String, Object?> row) => ActionPlan(
  id: row['id']! as String,
  workspaceId: row['workspace_id']! as String,
  auditId: row['audit_id'] as String?,
  title: row['title']! as String,
  horizonDays: (row['horizon_days']! as num).toInt(),
  tasks: sortTasks([
    for (final t in (row['action_tasks'] as List<Object?>? ?? const []).cast<Map<String, Object?>>())
      ActionTask(
        id: t['id']! as String,
        recommendationId: t['recommendation_id'] as String?,
        title: t['title']! as String,
        description: t['description'] as String?,
        status: t['status']! as String,
        priorityLevel: t['priority_level'] as String?,
        dueAt: t['due_at'] as String?,
        completedAt: t['completed_at'] as String?,
        version: (t['version'] as num?)?.toInt() ?? 1,
      ),
  ]),
);

class SupabasePlanRepository implements PlanRepository {
  SupabasePlanRepository(this._client, [ReadCache? cache]) : _cache = cache ?? MemoryReadCache();

  final sb.SupabaseClient _client;
  final ReadCache _cache;
  static const _columns =
      'id, workspace_id, audit_id, title, horizon_days, '
      'action_tasks(id, recommendation_id, title, description, status, priority_level, due_at, completed_at, version)';

  Future<T> _run<T>(Future<T> Function() action) async {
    try {
      return await action();
    } on DataError {
      rethrow;
    } on Object catch (e) {
      throw classifyDataError(e);
    }
  }

  @override
  Future<String> create(Map<String, Object?> plan) =>
      _run(() => _client.rpc<String>('create_action_plan', params: {'p_plan': plan}));

  static const _openTaskColumns =
      'id, title, status, priority_level, due_at, workspace_id, action_plans(audit_id), workspaces(name, status)';

  @override
  Future<List<OpenTask>> openTasks() => readThrough(
    _cache,
    userId: _client.auth.currentUser?.id,
    key: 'openTasks',
    shape: _openTaskColumns,
    fetch: () => _client
        .from('action_tasks')
        .select(_openTaskColumns)
        .inFilter('status', ['todo', 'in_progress'])
        .order('due_at', ascending: true, nullsFirst: false)
        .limit(openTasksMax),
    map: (raw) => [for (final r in rowsOf(raw)) ?openTaskFromRow(r)],
  );

  @override
  Future<ActionPlan?> forAudit(String auditId) => readThrough(
    _cache,
    userId: _client.auth.currentUser?.id,
    key: 'plan:$auditId',
    shape: _columns,
    fetch: () => _client
        .from('action_plans')
        .select(_columns)
        .eq('audit_id', auditId)
        .order('created_at', ascending: false)
        .limit(1)
        .maybeSingle(),
    map: (raw) {
      final row = rowOf(raw);
      return row == null ? null : actionPlanFromRow(row);
    },
  );

  @override
  Future<int> setTaskStatus(String workspaceId, String taskId, String status, int expectedVersion) => _run(() async {
    final rows = await _client
        .from('action_tasks')
        .update({'status': status})
        .eq('id', taskId)
        .eq('workspace_id', workspaceId)
        .eq('version', expectedVersion)
        .select('version');
    // Aucune ligne modifiée : la tâche a changé depuis sa lecture (ou n'est plus accessible).
    if (rows.isEmpty) throw const DataError(DataErrorKind.conflict);
    return (rows.first['version']! as num).toInt();
  });
}

/// Plan pas encore envoyé (file d'attente, charge utile au format SQL) : affiché avec des tâches à faire, version 1.
ActionPlan planFromPayload(Map<String, Object?> payload) => actionPlanFromRow({
  ...payload,
  'action_tasks': [
    for (final t in (payload['tasks'] as List<Object?>? ?? const []).cast<Map<String, Object?>>())
      {...t, 'status': 'todo', 'completed_at': null, 'version': 1},
  ],
});
